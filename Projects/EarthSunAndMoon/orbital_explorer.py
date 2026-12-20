import sys
import math
import json
import re
import urllib.parse
import urllib.request
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import numpy as np
from matplotlib.backends.backend_qtagg import FigureCanvasQTAgg
from matplotlib.figure import Figure
from matplotlib.patches import Circle, Ellipse, Polygon, Wedge
from PySide6.QtCore import QDateTime, Qt, QTimer
from PySide6.QtWidgets import (
    QApplication,
    QComboBox,
    QDateTimeEdit,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

AU_KM = 149_597_870.7
EARTH_RADIUS_KM = 6_378.137
MOON_RADIUS_KM = 1_737.4
BASE_MOON_DIST_KM = 384_400.0
MOON_INCLINATION_DEG = 5.145  # ecliptic inclination (approx)
SIDEREAL_DAY_S = 86_164.0905
LUNAR_PERIOD_S = 27.321661 * 86_400.0
EARTH_PERIOD_S = 365.25636 * 86_400.0
OBLIQUITY = np.deg2rad(23.439)
SIM_TICK_S = 0.05  # timer tick interval (seconds)

CITY_TIMEZONES = {
    "NYC": "America/New_York",
    "CHI": "America/Chicago",
    "DEN": "America/Denver",
    "LAX": "America/Los_Angeles",
}

UPCOMING_SOLAR_ECLIPSES = [
    ("2/6/27", datetime(2027, 2, 6, tzinfo=timezone.utc)),
    ("8/2/27", datetime(2027, 8, 2, tzinfo=timezone.utc)),
    ("1/26/28", datetime(2028, 1, 26, tzinfo=timezone.utc)),
    ("7/22/28", datetime(2028, 7, 22, tzinfo=timezone.utc)),
]
UPCOMING_LUNAR_ECLIPSES = [
    ("1/12/28", datetime(2028, 1, 12, tzinfo=timezone.utc)),
    ("7/6/28", datetime(2028, 7, 6, tzinfo=timezone.utc)),
    ("12/31/28", datetime(2028, 12, 31, tzinfo=timezone.utc)),
    ("6/26/29", datetime(2029, 6, 26, tzinfo=timezone.utc)),
]


# (Extra moon feature removed; simulation uses real ephemeris data.)


def rot_z(angle: float) -> np.ndarray:
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]])


def rot_x(angle: float) -> np.ndarray:
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]])


def rot_axis(v: np.ndarray, axis: np.ndarray, angle: float) -> np.ndarray:
    """Rotate vector v around axis by angle (radians) using Rodrigues' formula."""
    axis = np.asarray(axis, dtype=float)
    n = np.linalg.norm(axis)
    if n < 1e-15:
        return np.array(v, dtype=float)
    k = axis / n
    v = np.asarray(v, dtype=float)
    c, s = np.cos(angle), np.sin(angle)
    return v * c + np.cross(k, v) * s + k * np.dot(k, v) * (1.0 - c)


def _fetch_horizons_vectors(command: str, center: str, dt_utc: datetime):
    """Fetch heliocentric/ecliptic vectors from JPL Horizons (AU, AU/day). Returns (r, v) or None."""
    base = "https://ssd.jpl.nasa.gov/api/horizons.api"
    dt_utc = dt_utc.astimezone(timezone.utc)
    start = dt_utc.strftime("%Y-%m-%d %H:%M")
    stop = (dt_utc + timedelta(minutes=1)).strftime("%Y-%m-%d %H:%M")
    params = {
        "format": "json",
        "COMMAND": command,
        "OBJ_DATA": "NO",
        "MAKE_EPHEM": "YES",
        "EPHEM_TYPE": "VECTORS",
        "CENTER": center,
        "START_TIME": start,
        "STOP_TIME": stop,
        "STEP_SIZE": "1 m",
        "VEC_TABLE": "2",
        "REF_PLANE": "ECLIPTIC",
        "REF_SYSTEM": "J2000",
        "OUT_UNITS": "AU-D",
    }
    url = base + "?" + urllib.parse.urlencode(params, quote_via=urllib.parse.quote)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=10) as r:
        data = json.loads(r.read().decode("utf-8"))
    result = data["result"]
    m = re.search(
        r"X\s*=\s*([\-+0-9.Ee]+)\s*Y\s*=\s*([\-+0-9.Ee]+)\s*Z\s*=\s*([\-+0-9.Ee]+)\s*"
        r"VX\s*=\s*([\-+0-9.Ee]+)\s*VY\s*=\s*([\-+0-9.Ee]+)\s*VZ\s*=\s*([\-+0-9.Ee]+)",
        result,
    )
    if not m:
        return None
    vals = [float(m.group(i)) for i in range(1, 7)]
    return np.array(vals[:3], dtype=float), np.array(vals[3:], dtype=float)


def fetch_real_ephemeris(dt_utc: datetime):
    """Return real Earth (heliocentric) and Moon (Earth-centered) ecliptic vectors."""
    try:
        earth_r, earth_v = _fetch_horizons_vectors("'399'", "'500@10'", dt_utc)
        moon_r, moon_v = _fetch_horizons_vectors("'301'", "'500@399'", dt_utc)
        return {
            "earth_r_au": earth_r,
            "earth_v_au_d": earth_v,
            "moon_r_au": moon_r,
            "moon_v_au_d": moon_v,
            "source": "JPL Horizons",
        }
    except Exception:
        # Fallback: real snapshot near 2026-12-19 15:39 UTC (Horizons, ecliptic J2000)
        return {
            "earth_r_au": np.array([0.04515025731382347, 0.9828657264723073, -6.421965192654837e-05]),
            "earth_v_au_d": np.array([-0.01746228708790036, 0.0007185083530509769, -1.867035697075484e-07]),
            "moon_r_au": np.array([0.002230687959160653, 0.001127454039496672, 0.0002026468922759828]),
            "moon_v_au_d": np.array([-0.0003108485083368206, 0.0005175091422057668, 1.913234798005089e-05]),
            "source": "fallback snapshot",
        }


class OrbitalExplorer(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Sun-Earth-Moon Orbital Explorer")
        self.setWindowState(self.windowState() | Qt.WindowState.WindowMaximized)

        self.epoch = datetime(2026, 12, 19, 15, 39, tzinfo=timezone.utc)
        self.sim_time = self.epoch
        self.direction = 0  # -1 reverse, 0 paused, +1 forward
        self.base_time_scale_s_per_tick = 3600.0 * 3.0  # 3 hours per tick at 1x (halved)
        self.speed_multiplier = 1
        self.time_scale_s_per_tick = self.base_time_scale_s_per_tick
        self.selected_city = "NYC"
        self.tz_name = CITY_TIMEZONES[self.selected_city]
        self._tz_fallback_notice_shown = False
        self._updating_time_edit = False

        # Real ephemeris initial state (Earth heliocentric, Moon Earth-centered) in ecliptic J2000
        self._set_state_from_ephemeris(self.sim_time)

        root = QWidget()
        self.setCentralWidget(root)
        main_layout = QVBoxLayout(root)

        # Middle info line (date / moon period tracker)
        self.date_info_label = QLabel()
        self.date_info_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        self.date_info_label.setStyleSheet("font-weight: 600; padding: 4px; font-size: 24px;")
        main_layout.addWidget(self.date_info_label)

        # Matplotlib canvases (2 rows x 3 cols)
        self.fig = Figure(figsize=(16, 9), constrained_layout=True)
        gs = self.fig.add_gridspec(2, 3)
        # Tile layout (1-based rows/cols):
        # 1,1 moon top-down     | 1,2 sun from Earth | 1,3 view of moon from Earth
        # 2,1 top-down ecliptic | 2,2 orthogonal view | 2,3 earth sun-side shadow
        self.ax_earth_moon_top = self.fig.add_subplot(gs[0, 0])  # tile 1,1
        self.ax_sun_from_earth = self.fig.add_subplot(gs[0, 1])  # tile 1,2
        self.ax_earth_moon = self.fig.add_subplot(gs[0, 2])      # tile 1,3
        self.ax_top = self.fig.add_subplot(gs[1, 0])             # tile 2,1
        self.ax_side = self.fig.add_subplot(gs[1, 1])            # tile 2,2
        self.ax_earth_shadow = self.fig.add_subplot(gs[1, 2])    # tile 2,3

        self.canvas = FigureCanvasQTAgg(self.fig)
        main_layout.addWidget(self.canvas, stretch=1)

        # Eclipse preset buttons (bottom)
        presets = QVBoxLayout()
        solar_row = QHBoxLayout()
        solar_row.addWidget(QLabel("Upcoming Solar Eclipses:"))
        self.solar_eclipse_buttons = []
        for label, dt in UPCOMING_SOLAR_ECLIPSES:
            b = QPushButton(label)
            b.clicked.connect(lambda _=False, when=dt: self._jump_to_eclipse_preset(when))
            self.solar_eclipse_buttons.append(b)
            solar_row.addWidget(b)
        solar_row.addStretch(1)
        presets.addLayout(solar_row)

        lunar_row = QHBoxLayout()
        lunar_row.addWidget(QLabel("Upcoming Lunar Eclipses:"))
        self.lunar_eclipse_buttons = []
        for label, dt in UPCOMING_LUNAR_ECLIPSES:
            b = QPushButton(label)
            b.clicked.connect(lambda _=False, when=dt: self._jump_to_eclipse_preset(when))
            self.lunar_eclipse_buttons.append(b)
            lunar_row.addWidget(b)
        lunar_row.addStretch(1)
        presets.addLayout(lunar_row)
        main_layout.addLayout(presets)

        # Controls bar (bottom)
        controls = QHBoxLayout()
        self.time_label = QLabel()
        self.time_label.setMinimumWidth(280)

        self.city_combo = QComboBox()
        self.city_combo.addItems(list(CITY_TIMEZONES.keys()))
        self.city_combo.setCurrentText(self.selected_city)

        self.time_edit = QDateTimeEdit()
        self.time_edit.setDisplayFormat("yyyy-MM-dd HH:mm:ss")
        self.time_edit.setCalendarPopup(True)
        self.time_edit.setMinimumWidth(190)

        self.btn_play = QPushButton("Play")
        self.btn_pause = QPushButton("Pause")
        self.btn_reset = QPushButton("Reset Time")
        self.btn_play.setToolTip("Play")
        self.btn_pause.setToolTip("Pause")

        controls.addWidget(self.time_label)
        controls.addWidget(QLabel("City:"))
        controls.addWidget(self.city_combo)
        controls.addWidget(self.time_edit)
        controls.addWidget(self.btn_play)
        controls.addWidget(self.btn_pause)
        controls.addWidget(self.btn_reset)
        main_layout.addLayout(controls)

        # Wire events
        self.btn_play.clicked.connect(self._play_forward)
        self.btn_pause.clicked.connect(self._pause)
        self.btn_reset.clicked.connect(self._reset_time)
        self.city_combo.currentTextChanged.connect(self._on_city_changed)
        self.time_edit.dateTimeChanged.connect(self._on_time_edited)

        self.timer = QTimer(self)
        self.timer.setInterval(50)
        self.timer.timeout.connect(self._tick)
        self._in_eclipse = False
        self._eclipse_kind = None  # 'solar' | 'lunar' | None
        self._visual_eclipse_kind = None
        self._normal_time_scale_s_per_tick = self.time_scale_s_per_tick
        self._eclipse_blend = 0.0
        self._eclipse_visual_timer = QTimer(self)
        self._eclipse_visual_timer.setInterval(50)
        self._eclipse_visual_timer.timeout.connect(self._animate_eclipse_visual)
        self.shadow_history = deque()  # (t_utc, x_km, y_km, in_eclipse)
        self._last_shadow_history_time = None
        self._pre_eclipse_direction = None
        self._pre_eclipse_speed_multiplier = None
        self._pre_eclipse_time_scale = None
        self._eclipse_wall_last = None
        self._eclipse_sim_accum_s = 0.0
        self._update_transport_status()

        self._sync_time_edit_from_sim()
        self._update_eclipse_preset_buttons()
        self._redraw()

    def _play_forward(self):
        self.direction = 1
        self.speed_multiplier = 1
        self._normal_time_scale_s_per_tick = self.base_time_scale_s_per_tick * self.speed_multiplier
        if not self._in_eclipse:
            self.time_scale_s_per_tick = self._normal_time_scale_s_per_tick
        self.timer.start()
        self._update_transport_status()
        self._update_eclipse_preset_buttons()
        self._update_eclipse_preset_buttons()
        self._update_eclipse_preset_buttons()

    def _pause(self):
        self.direction = 0
        self.timer.stop()
        self._update_transport_status()
        self._update_eclipse_preset_buttons()

    def _update_transport_status(self):
        # Status line removed per UI request; keep method as a no-op hook for existing calls.
        return

    def _update_eclipse_preset_buttons(self):
        for b in getattr(self, 'solar_eclipse_buttons', []):
            b.setEnabled(True)
        for b in getattr(self, 'lunar_eclipse_buttons', []):
            b.setEnabled(True)

    def _jump_to_eclipse_preset(self, dt_utc: datetime):
        # Stop the current run while loading, then start the selected simulation.
        self.timer.stop()
        self.sim_time = dt_utc.astimezone(timezone.utc) - timedelta(days=7)
        self.shadow_history.clear()
        self._last_shadow_history_time = None
        self._in_eclipse = False
        self._eclipse_kind = None
        self._visual_eclipse_kind = None
        self._eclipse_blend = 0.0
        self._eclipse_visual_timer.stop()
        self._eclipse_wall_last = None
        self._eclipse_sim_accum_s = 0.0
        self._pre_eclipse_direction = None
        self._pre_eclipse_speed_multiplier = None
        self._pre_eclipse_time_scale = None
        self.direction = 1
        self.speed_multiplier = 1
        self._normal_time_scale_s_per_tick = self.base_time_scale_s_per_tick
        self.time_scale_s_per_tick = self._normal_time_scale_s_per_tick
        self._set_state_from_ephemeris(self.sim_time)
        self._sync_time_edit_from_sim()
        self._update_eclipse_preset_buttons()
        self._redraw()
        if not self._in_eclipse:
            self.timer.start()

    def _set_state_from_ephemeris(self, dt_utc: datetime):
        """Load real Earth/Moon state vectors for the given UTC time."""
        self.ephem = fetch_real_ephemeris(dt_utc)
        self.earth_helio_au = self.ephem["earth_r_au"].copy()
        self.earth_vel_au_d = self.ephem["earth_v_au_d"].copy()
        self.moon_rel_eci_km = self.ephem["moon_r_au"].copy() * AU_KM
        self.moon_vel_km_s = (self.ephem["moon_v_au_d"].copy() * AU_KM) / 86400.0
        source = self.ephem.get("source", "ephemeris")
        # status line removed


    def _resolve_tz(self, city: str):
        tz_name = CITY_TIMEZONES.get(city, "UTC")
        try:
            return ZoneInfo(tz_name), tz_name
        except ZoneInfoNotFoundError:
            # Windows Python environments may lack IANA tzdata; fall back to UTC.
            if not self._tz_fallback_notice_shown:
                pass
                self._tz_fallback_notice_shown = True
            return timezone.utc, "UTC"

    def _sync_time_edit_from_sim(self):
        tz, _ = self._resolve_tz(self.selected_city)
        local_dt = self.sim_time.astimezone(tz)
        qdt = QDateTime(
            local_dt.year,
            local_dt.month,
            local_dt.day,
            local_dt.hour,
            local_dt.minute,
            local_dt.second,
        )
        self._updating_time_edit = True
        try:
            self.time_edit.setDateTime(qdt)
        finally:
            self._updating_time_edit = False

    def _on_city_changed(self, city: str):
        self.selected_city = city
        self.tz_name = CITY_TIMEZONES.get(city, "UTC")
        self._sync_time_edit_from_sim()
        self._redraw()

    def _on_time_edited(self, qdt: QDateTime):
        if self._updating_time_edit:
            return
        tz, _ = self._resolve_tz(self.selected_city)
        py_dt = qdt.toPython() if hasattr(qdt, "toPython") else datetime(
            qdt.date().year(), qdt.date().month(), qdt.date().day(),
            qdt.time().hour(), qdt.time().minute(), qdt.time().second(),
        )
        # Interpret entered time as local time in selected city.
        if py_dt.tzinfo is None:
            local_dt = py_dt.replace(tzinfo=tz)
        else:
            local_dt = py_dt.astimezone(tz)
        self.sim_time = local_dt.astimezone(timezone.utc)
        # Snap to real ephemeris state at the selected time
        self.shadow_history.clear()
        self._last_shadow_history_time = None
        self._set_state_from_ephemeris(self.sim_time)
        self._redraw()



    def _set_dir(self, d: int):
        self.direction = d
        if d == 0:
            self.timer.stop()
        else:
            self.timer.start()

    def _step_forward(self):
        # Traditional transport behavior:
        # - if paused: start forward at 1x
        # - if already forward: increase speed
        # - if reversing: slow reverse down toward pause, then forward
        if self.direction <= 0:
            self.direction = 1
            self.speed_multiplier = 1
        else:
            self.speed_multiplier = min(self.speed_multiplier * 2, 64)
        self._normal_time_scale_s_per_tick = self.base_time_scale_s_per_tick * self.speed_multiplier
        if not self._in_eclipse:
            self.time_scale_s_per_tick = self._normal_time_scale_s_per_tick
        self.timer.start()
        self._update_transport_status()

    def _step_reverse(self):
        # - if paused: start reverse at 1x
        # - if already reversing: increase reverse speed
        # - if forwarding: slow down toward pause, then reverse
        if self.direction >= 0:
            if self.direction == 1 and self.speed_multiplier > 1:
                self.speed_multiplier = max(1, self.speed_multiplier // 2)
                self.direction = 1
            elif self.direction == 1 and self.speed_multiplier == 1:
                self.direction = 0
                self.timer.stop()
                self._update_transport_status()
                self._update_eclipse_preset_buttons()
                return
            else:
                self.direction = -1
                self.speed_multiplier = 1
        else:
            self.speed_multiplier = min(self.speed_multiplier * 2, 64)
        self._normal_time_scale_s_per_tick = self.base_time_scale_s_per_tick * self.speed_multiplier
        if not self._in_eclipse:
            self.time_scale_s_per_tick = self._normal_time_scale_s_per_tick
        if self.direction == 0:
            self.timer.stop()
        else:
            self.timer.start()
        self._update_transport_status()
        self._update_eclipse_preset_buttons()

    def _reset_time(self):
        self.sim_time = self.epoch
        self.shadow_history.clear()
        self._last_shadow_history_time = None
        self._in_eclipse = False
        self._eclipse_kind = None
        self._visual_eclipse_kind = None
        self._eclipse_wall_last = None
        self._eclipse_sim_accum_s = 0.0
        self._pre_eclipse_direction = None
        self._pre_eclipse_speed_multiplier = None
        self._pre_eclipse_time_scale = None
        self.direction = 0
        self.timer.stop()
        # Reset to real ephemeris state at the epoch/start time
        self.ephem = fetch_real_ephemeris(self.sim_time)
        self.earth_helio_au = self.ephem["earth_r_au"].copy()
        self.earth_vel_au_d = self.ephem["earth_v_au_d"].copy()
        self.moon_rel_eci_km = self.ephem["moon_r_au"].copy() * AU_KM
        self.moon_vel_km_s = (self.ephem["moon_v_au_d"].copy() * AU_KM) / 86400.0
        self._sync_time_edit_from_sim()
        self._update_transport_status()
        self._update_eclipse_preset_buttons()
        self._redraw()

    def _set_eclipse_visual(self, active: bool, kind: str | None = None):
        # Smooth-ish blend step per redraw
        target = 1.0 if active else 0.0
        # Simple easing toward target
        self._eclipse_blend += (target - self._eclipse_blend) * 0.08
        if abs(self._eclipse_blend - target) < 0.01:
            self._eclipse_blend = target

        blend = self._eclipse_blend
        visual_kind = kind or getattr(self, "_visual_eclipse_kind", None)
        base = np.array([1.0, 1.0, 1.0], dtype=float)
        if visual_kind == "solar":
            # Solar eclipse: fade white -> red -> black
            red = np.array([0.69, 0.21, 0.11], dtype=float)
            black = np.array([0.0, 0.0, 0.0], dtype=float)
            t = float(np.clip(blend, 0.0, 1.0))
            if t < 0.5:
                k = t / 0.5
                c = base * (1 - k) + red * k
            else:
                k = (t - 0.5) / 0.5
                c = red * (1 - k) + black * k
            fig_c = c
            ax_c = 0.55 * c  # keep axes slightly darker for contrast
            text_col = "#f2d6cf" if t < 0.85 else "#e6e6e6"
        else:
            # Lunar eclipse/default: fade white -> blood-moon red
            blood = np.array([176, 54, 28], dtype=float) / 255.0
            c = base * (1 - blend) + blood * blend
            fig_c = c
            ax_c = base * (1 - blend) + np.array([0.45, 0.12, 0.08], dtype=float) * blend
            text_col = "#f5e6df" if blend > 0.5 else "#000000"

        c255 = np.clip(c * 255.0, 0, 255).astype(int)
        bg = f"rgb({c255[0]}, {c255[1]}, {c255[2]})"
        self.centralWidget().setStyleSheet(f"background-color: {bg}; color: {text_col};")
        self.canvas.setStyleSheet(f"background-color: {bg};")
        self.date_info_label.setStyleSheet(
            f"font-weight: 600; padding: 4px; font-size: 24px; background-color: transparent; color: {text_col};"
        )
        self.time_label.setStyleSheet(f"background-color: transparent; color: {text_col};")
        # status line removed
        if not active and blend <= 0.02:
            self._visual_eclipse_kind = None

        # Also tint the whole figure (including all plot backgrounds)
        fig_rgba = np.array([fig_c[0], fig_c[1], fig_c[2], 1.0])
        ax_rgba = np.array([ax_c[0], ax_c[1], ax_c[2], 1.0])
        self.fig.patch.set_facecolor(fig_rgba)
        for ax in [self.ax_top, self.ax_side, self.ax_earth_moon, self.ax_earth_moon_top, self.ax_earth_shadow, self.ax_sun_from_earth]:
            ax.set_facecolor(ax_rgba)
            ax.title.set_color(text_col)
            ax.xaxis.label.set_color(text_col)
            ax.yaxis.label.set_color(text_col)
            for spine in ax.spines.values():
                spine.set_color(text_col)
                spine.set_alpha(0.25 if blend > 0 else 0.0)
            ax.tick_params(colors=text_col)

    def _animate_eclipse_visual(self):
        """Animate eclipse colors independently of simulation playback."""
        self._set_eclipse_visual(self._in_eclipse, self._eclipse_kind)
        self.canvas.draw_idle()
        if (self._in_eclipse and self._eclipse_blend >= 0.99) or (
            not self._in_eclipse and self._eclipse_blend <= 0.01
        ):
            self._eclipse_visual_timer.stop()

    @staticmethod
    def _is_solar_eclipse(sun_au: np.ndarray, earth_au: np.ndarray, moon_au: np.ndarray) -> bool:
        # Check if the Sun->Moon ray continues and hits Earth (Moon between Sun and Earth).
        sm = moon_au - sun_au
        sm_len2 = float(np.dot(sm, sm))
        if sm_len2 < 1e-18:
            return False
        # Project Earth center onto the Sun->Moon line (Moon is at u = 1.0)
        u = float(np.dot(earth_au - sun_au, sm) / sm_len2)
        if u <= 1.0:
            return False
        closest = sun_au + u * sm
        dist_au = float(np.linalg.norm(earth_au - closest))
        earth_r_au = EARTH_RADIUS_KM / AU_KM
        # Small tolerance for this simplified model/visualization
        return dist_au <= (earth_r_au * 1.15)

    @staticmethod
    def _is_lunar_eclipse(sun_au: np.ndarray, earth_au: np.ndarray, moon_au: np.ndarray) -> bool:
        # Lunar eclipse when Moon passes behind Earth relative to Sun (Earth between Sun and Moon)
        # and Moon intersects the Sun-Earth line (Earth's shadow axis).
        se = earth_au - sun_au
        se_len2 = float(np.dot(se, se))
        if se_len2 < 1e-18:
            return False
        # Project Moon center onto Sun->Earth line (Earth is at u = 1.0)
        u = float(np.dot(moon_au - sun_au, se) / se_len2)
        if u <= 1.0:
            return False  # Moon must be behind Earth, not between Sun and Earth
        closest = sun_au + u * se
        dist_au = float(np.linalg.norm(moon_au - closest))
        # Approximate umbra radius at Moon distance along shadow axis.
        sun_r_au = 695700.0 / AU_KM
        earth_r_au = EARTH_RADIUS_KM / AU_KM
        # Similar triangles: umbra radius shrinks linearly from Earth's radius.
        # At Earth (u=1), radius ~= earth_r_au. At Sun-Earth distance scaled further, taper by Sun/Earth geometry.
        d_se_au = math.sqrt(se_len2)
        d_sm_au = u * d_se_au
        # Umbra cone apex distance beyond Earth:
        # apex / earth_r = (apex + d_se) / sun_r => apex = d_se * earth_r / (sun_r - earth_r)
        denom = max(sun_r_au - earth_r_au, 1e-12)
        apex_from_earth = d_se_au * earth_r_au / denom
        dist_earth_to_moon_along_axis = max(d_sm_au - d_se_au, 0.0)
        umbra_r_au = earth_r_au * max(0.0, 1.0 - (dist_earth_to_moon_along_axis / (apex_from_earth + 1e-12)))
        # Allow small tolerance and include partial contact via lunar radius
        moon_r_au = MOON_RADIUS_KM / AU_KM
        return dist_au <= (umbra_r_au + moon_r_au * 0.25)

    @staticmethod
    def _sun_facing_basis(sun_dir_eci: np.ndarray):
        """Return orthonormal basis (right, up, normal) for a plane facing the Sun."""
        n = np.array(sun_dir_eci, dtype=float)
        n_norm = np.linalg.norm(n)
        if n_norm < 1e-12:
            n = np.array([1.0, 0.0, 0.0])
        else:
            n /= n_norm
        ref = np.array([0.0, 0.0, 1.0])
        if abs(np.dot(ref, n)) > 0.98:
            ref = np.array([0.0, 1.0, 0.0])
        right = np.cross(ref, n)
        right /= np.linalg.norm(right) + 1e-12
        up = np.cross(n, right)
        up /= np.linalg.norm(up) + 1e-12
        return right, up, n


    def _propagate_state(self, dt_seconds: float):
        """Propagate Earth/Moon state from real initial vectors (simple two-body)."""
        if dt_seconds == 0:
            return
        dt = float(dt_seconds)
        mu_sun = 1.32712440018e11  # km^3/s^2
        mu_earth = 398600.4418     # km^3/s^2

        # Earth around Sun (heliocentric, km)
        er = self.earth_helio_au * AU_KM
        ev = self.earth_vel_au_d * AU_KM / 86400.0
        er_norm = np.linalg.norm(er)
        ea = -mu_sun * er / (er_norm**3 + 1e-30)
        ev_new = ev + ea * dt
        er_new = er + ev_new * dt
        # Moon around Earth (Earth-centered, km)
        mr = self.moon_rel_eci_km.copy()
        mv = self.moon_vel_km_s.copy()
        mr_norm = np.linalg.norm(mr)
        ma = -mu_earth * mr / (mr_norm**3 + 1e-30)
        mv_new = mv + ma * dt
        mr_new = mr + mv_new * dt

        self.earth_helio_au = er_new / AU_KM
        self.earth_vel_au_d = (ev_new / AU_KM) * 86400.0
        self.moon_rel_eci_km = mr_new
        self.moon_vel_km_s = mv_new
        self.sim_time += timedelta(seconds=dt)

    def _tick(self):
        if self._in_eclipse:
            # Real-time progression during eclipse, with 1-minute propagation granularity.
            # Accumulate wall-clock elapsed time and advance simulation in 60s chunks.
            import time as _time
            now = _time.monotonic()
            if self._eclipse_wall_last is None:
                self._eclipse_wall_last = now
            self._eclipse_sim_accum_s += (now - self._eclipse_wall_last)
            self._eclipse_wall_last = now
            # Prevent huge catch-up bursts after stalls.
            if self._eclipse_sim_accum_s > 10.0:
                self._eclipse_sim_accum_s = 10.0
            while self._eclipse_sim_accum_s >= 60.0:
                self._propagate_state(60.0)
                self._eclipse_sim_accum_s -= 60.0
        else:
            dt = self.direction * self.time_scale_s_per_tick
            self._propagate_state(dt)
        self._redraw()

    def _redraw(self):
        t_s = (self.sim_time - self.epoch).total_seconds()
        tz, tz_name = self._resolve_tz(self.selected_city)
        local_dt = self.sim_time.astimezone(tz)
        label_tz = tz_name.split("/")[-1].replace("_", " ")
        self.time_label.setText(
            f"{self.selected_city} ({label_tz}): {local_dt:%Y-%m-%d %H:%M:%S}"
        )

        # Moon period tracker (based on real propagated moon longitude)
        moon_angle = float(np.arctan2(self.moon_rel_eci_km[1], self.moon_rel_eci_km[0]) % (2 * np.pi))
        moon_period_day = (moon_angle / (2 * np.pi)) * 27.321661
        day_of_year = local_dt.timetuple().tm_yday
        self.date_info_label.setText(
            f"{local_dt:%B} {local_dt.day:02d}, {local_dt.year}   |   Day of Year: {day_of_year:03d}   |   "
            f"Moon Cycle: {moon_period_day:2.0f}/27"
        )

        # Real ephemeris state (propagated)
        earth_helio_au = self.earth_helio_au.copy()
        sun_helio_au = np.zeros(3)
        moon_rel_eci_km = self.moon_rel_eci_km.copy()
        moon_helio_au = earth_helio_au + moon_rel_eci_km / AU_KM
        r_m_km = float(np.linalg.norm(moon_rel_eci_km))
        h_m = np.cross(moon_rel_eci_km, self.moon_vel_km_s)
        h_mn = float(np.linalg.norm(h_m))
        inc_m = float(np.arccos(np.clip(h_m[2] / (h_mn + 1e-12), -1.0, 1.0))) if h_mn > 1e-12 else np.deg2rad(MOON_INCLINATION_DEG)
        theta_m = float(np.arctan2(moon_rel_eci_km[1], moon_rel_eci_km[0]))

        # Rotation matrices
        gmst = 2 * np.pi * (t_s / SIDEREAL_DAY_S)
        R_eci_to_ecef = rot_z(gmst) @ rot_x(OBLIQUITY)
        R_mci_to_mbody = rot_z(theta_m)  # tidally locked baseline

        sun_dir_eci = (sun_helio_au - earth_helio_au)
        sun_dir_eci /= np.linalg.norm(sun_dir_eci) + 1e-12

        # Eclipse detection
        solar_eclipse = self._is_solar_eclipse(sun_helio_au, earth_helio_au, moon_helio_au)
        lunar_eclipse = self._is_lunar_eclipse(sun_helio_au, earth_helio_au, moon_helio_au)
        eclipse_kind = "solar" if solar_eclipse else ("lunar" if lunar_eclipse else None)
        eclipse_active = eclipse_kind is not None
        prev_eclipse = self._in_eclipse
        prev_kind = self._eclipse_kind
        self._in_eclipse = eclipse_active
        self._eclipse_kind = eclipse_kind
        if eclipse_kind is not None:
            self._visual_eclipse_kind = eclipse_kind
        if eclipse_active and not prev_eclipse:
            # Pause the simulation when an eclipse occurs.
            self._pre_eclipse_direction = None
            self._pre_eclipse_speed_multiplier = None
            self._pre_eclipse_time_scale = None
            self._eclipse_wall_last = None
            self._eclipse_sim_accum_s = 0.0
            self.direction = 0
            self.timer.stop()
            self._update_eclipse_preset_buttons()
        elif eclipse_active and prev_eclipse and (prev_kind != eclipse_kind):
            # Kind changed (rare) - stay paused.
            self.direction = 0
            self.timer.stop()
            self._update_eclipse_preset_buttons()
        elif (not eclipse_active) and prev_eclipse:
            # Eclipse ended; remain paused (user can resume manually).
            self._eclipse_kind = None
            self._eclipse_wall_last = None
            self._eclipse_sim_accum_s = 0.0
            self.direction = 0
            self.timer.stop()
            self._update_eclipse_preset_buttons()
        self._update_transport_status()
        self._set_eclipse_visual(eclipse_active)

        # 1. Top-down 2D view (heliocentric ecliptic XY)
        ax = self.ax_top
        ax.clear()
        circ = np.linspace(0, 2 * np.pi, 300)
        ax.plot(np.cos(circ), np.sin(circ), "--", color="gray", lw=0.8, label="Earth orbit (1 AU)")
        ax.scatter([0], [0], s=320, color="gold", edgecolors="orange", zorder=5, label="Sun")

        # Show moon orbit around Earth at exaggerated scale for visibility in top-down view
        moon_vis_scale = 120.0  # visual exaggeration for top-down plot
        moon_rel_vis_au = (r_m_km / AU_KM) * moon_vis_scale * moon_rel_eci_km / r_m_km
        moon_vis_au = earth_helio_au + moon_rel_vis_au

        # 2D moon-created shadows in top-down view (visual lengths in AU units)
        # Use direction from each body to Sun for orientation
        earth_to_sun = -earth_helio_au[:2]
        moon_to_sun = -moon_vis_au[:2]
        self._draw_shadow(ax, moon_vis_au[:2], 0.0, moon_to_sun, 0.45, label="Moon shadow", visual_radius=0.022)

        # Earth and Moon as half-lit disks
        self._draw_half_shadow(ax, earth_helio_au[:2], 0.045, earth_to_sun, light_color="#4ea1ff", zorder=6)
        self._draw_half_shadow(ax, moon_vis_au[:2], 0.022, moon_to_sun, light_color="#d8d8d8", zorder=7)

        moon_orbit_vis = earth_helio_au[:2, None] + (r_m_km / AU_KM) * moon_vis_scale * np.vstack([
            np.cos(circ),
            np.sin(circ) * np.cos(inc_m),
        ])
        ax.plot(moon_orbit_vis[0], moon_orbit_vis[1], ":", color="#c0c0c0", lw=1.2, label=f"Moon orbit (x{int(moon_vis_scale)} visual)")



        ax.set_aspect("equal")
        ax.set_xlim(-1.6, 1.6)
        ax.set_ylim(-1.6, 1.6)
        ax.axis("off")
        ax.set_title("")

        # 2. Orthogonal side view (view direction aligned with Sun->Earth; Sun fixed at left 0,0)
        ax = self.ax_side
        ax.clear()

        # Basis for plane orthogonal to Sun->Earth vector
        se = earth_helio_au - sun_helio_au
        se_norm = np.linalg.norm(se)
        u_se = se / (se_norm + 1e-12)
        ref = np.array([0.0, 0.0, 1.0])
        if abs(np.dot(ref, u_se)) > 0.98:
            ref = np.array([0.0, 1.0, 0.0])
        v1 = np.cross(u_se, ref)
        v1 /= np.linalg.norm(v1) + 1e-12
        v2 = np.cross(u_se, v1)
        v2 /= np.linalg.norm(v2) + 1e-12

        def proj_se(v):
            # x axis is along Sun->Earth direction (Sun at 0), y is orthogonal component
            return np.array([np.dot(v, u_se), np.dot(v, v2)])

        sun_p = np.array([0.0, 0.0])
        earth_p = proj_se(earth_helio_au - sun_helio_au)
        # Exaggerate out-of-ecliptic component in this orthogonal panel only (visual aid).
        # Scale the real moon Z component (not a synthetic angle) so node/eclipse alignment is preserved.
        z_exag = 5.0
        moon_rel_vis_side_km = moon_rel_eci_km.copy()
        moon_rel_vis_side_km[2] *= z_exag
        moon_vis_au_side = earth_helio_au + (moon_vis_scale / AU_KM) * moon_rel_vis_side_km
        moon_p = proj_se(moon_vis_au_side - sun_helio_au)

        # Keep orbit context (projected)
        earth_orbit_p = np.vstack([
            np.dot(np.vstack([np.cos(circ), np.sin(circ), np.zeros_like(circ)]).T, u_se),
            np.dot(np.vstack([np.cos(circ), np.sin(circ), np.zeros_like(circ)]).T, v2),
        ])
        ax.plot(earth_orbit_p[0], earth_orbit_p[1], "--", color="gray", lw=0.8, label="Earth orbit (proj)")
        ax.axhline(0.0, color="#555555", lw=0.6, alpha=0.4)
        ax.scatter([sun_p[0]], [sun_p[1]], s=220, color="gold", edgecolors="orange", zorder=5, label="Sun")

        # Moon shadow (moon-created) in this projected plane, away from Sun direction
        earth_to_sun_proj = sun_p - earth_p
        moon_to_sun_proj = sun_p - moon_p
        self._draw_shadow(ax, moon_p, 0.0, moon_to_sun_proj, 0.45, label="Moon shadow", visual_radius=0.022)

        # Earth/Moon disks
        self._draw_half_shadow(ax, earth_p, 0.045, earth_to_sun_proj, light_color="#4ea1ff", zorder=6)
        self._draw_half_shadow(ax, moon_p, 0.022, moon_to_sun_proj, light_color="#d8d8d8", zorder=7)

        # Moon orbit around Earth (projected, visually exaggerated)
        # Exaggerate only the real out-of-ecliptic (Z) component so nodes/eclipse geometry stay aligned.
        z_exag = 5.0
        if h_mn > 1e-12:
            i_m = moon_rel_eci_km / (r_m_km + 1e-12)
            k_m = h_m / h_mn
            j_m = np.cross(k_m, i_m)
            j_mn = np.linalg.norm(j_m)
            if j_mn > 1e-12:
                j_m = j_m / j_mn
            else:
                j_m = np.array([0.0, 1.0, 0.0])
            orbit_km = (np.cos(circ)[:, None] * i_m[None, :] + np.sin(circ)[:, None] * j_m[None, :]) * r_m_km
        else:
            orbit_km = np.vstack([np.cos(circ), np.sin(circ), np.zeros_like(circ)]).T * r_m_km
        orbit_km[:, 2] *= z_exag
        moon_orbit_side = earth_p[:, None] + (moon_vis_scale / AU_KM) * np.vstack([orbit_km @ u_se, orbit_km @ v2])
        ax.plot(moon_orbit_side[0], moon_orbit_side[1], ":", color="#c0c0c0", lw=1.0, label=f"Moon orbit (x{int(moon_vis_scale)} visual, Z exaggerated)")



        ax.set_aspect("equal")
        ax.set_xlim(-0.2, 1.8)
        ax.set_ylim(-0.8, 0.8)
        ax.axis("off")
        ax.set_title("")

        # 3. Moon-to-Earth 2D view (Moon only, as seen from Earth)
        ax = self.ax_earth_moon
        ax.clear()

        # Observer is on Earth looking toward the Moon.
        obs_vec = moon_rel_eci_km.copy()  # Earth -> Moon
        obs_norm = np.linalg.norm(obs_vec)
        if obs_norm < 1e-9:
            obs_dir = np.array([1.0, 0.0, 0.0])
        else:
            obs_dir = obs_vec / obs_norm

        up = np.array([0.0, 0.0, 1.0])  # ecliptic north
        right = np.cross(up, obs_dir)
        rnorm = np.linalg.norm(right)
        if rnorm < 1e-9:
            right = np.array([1.0, 0.0, 0.0])
        else:
            right /= rnorm
        up2 = np.cross(obs_dir, right)

        # Project Sun direction into the observer's view plane (Moon disk coordinates)
        sun_xy_view = np.array([np.dot(sun_dir_eci, right), np.dot(sun_dir_eci, up2)])
        sun_xy_norm = np.linalg.norm(sun_xy_view)
        if sun_xy_norm < 1e-9:
            sun_xy_view = np.array([1.0, 0.0])
            sun_xy_norm = 1.0
        sun_xy_unit = sun_xy_view / sun_xy_norm

        # Base moon disk
        ax.add_patch(Circle((0.0, 0.0), 1.0, facecolor="#8a8f96", edgecolor="#d8d8d8", linewidth=0.8, zorder=2))

        # Surface shadow/illumination on the Moon disk (terminator approximation).
        # obs_dir points Earth -> Moon. sun_dir_eci points Earth -> Sun.
        # dot > 0  => Moon and Sun same direction from Earth => new moon (dark from Earth).
        # dot < 0  => opposite directions => full moon (lit from Earth).
        sun_side = float(np.dot(sun_dir_eci, obs_dir))
        phase_k = np.clip((1.0 - sun_side) / 2.0, 0.0, 1.0)  # 0=new, 1=full (as seen from Earth)

        # Draw dark side base and then lit portion.
        ax.add_patch(Circle((0.0, 0.0), 1.0, facecolor="#2f3338", edgecolor="none", zorder=3))
        # Lit hemisphere facing the sun in projected view (physical lighting on moon surface)
        sun_angle = np.degrees(np.arctan2(sun_xy_unit[1], sun_xy_unit[0]))
        ax.add_patch(Wedge((0.0, 0.0), 1.0, sun_angle - 90.0, sun_angle + 90.0,
                           facecolor="#d7d7d7", edgecolor="none", zorder=4))
        # Phase adjustment (observer view): use ellipse overlay to approximate terminator.
        ellipse_width = 2.0 * abs(2.0 * phase_k - 1.0)  # 0 at quarter, 2 at new/full
        if ellipse_width > 1e-3:
            ellipse = Ellipse((0.0, 0.0), width=ellipse_width, height=2.0,
                              angle=sun_angle, facecolor=("#d7d7d7" if phase_k >= 0.5 else "#2f3338"),
                              edgecolor="none", zorder=5)
            ax.add_patch(ellipse)
        # Re-apply limb for clean edge
        ax.add_patch(Circle((0.0, 0.0), 1.0, facecolor="none", edgecolor="#e0e0e0", linewidth=1.0, zorder=6))

        ax.set_aspect("equal")
        ax.set_xlim(-1.5, 1.5)
        ax.set_ylim(-1.5, 1.5)
        ax.axis("off")
        ax.set_title("Moon As Seen From Earth")

        # 4. Moon-to-Earth 2D top-down view (Moon only, surface shadow from above)
        ax = self.ax_earth_moon_top
        ax.clear()

        # Top-down observer: looking down along -Z (from above ecliptic north).
        obs_dir_td = np.array([0.0, 0.0, -1.0])
        right_td = np.array([1.0, 0.0, 0.0])
        up_td = np.array([0.0, 1.0, 0.0])

        sun_xy_view_td = np.array([np.dot(sun_dir_eci, right_td), np.dot(sun_dir_eci, up_td)])
        sun_xy_norm_td = np.linalg.norm(sun_xy_view_td)
        if sun_xy_norm_td < 1e-9:
            sun_xy_view_td = np.array([1.0, 0.0])
            sun_xy_norm_td = 1.0
        sun_xy_unit_td = sun_xy_view_td / sun_xy_norm_td

        # Base moon disk (top-down)
        ax.add_patch(Circle((0.0, 0.0), 1.0, facecolor="#8a8f96", edgecolor="#d8d8d8", linewidth=0.8, zorder=2))

        # Surface shadow/illumination on the Moon disk (terminator approximation).
        sun_side_td = float(np.dot(sun_dir_eci, obs_dir_td))
        phase_k_td = np.clip((1.0 - sun_side_td) / 2.0, 0.0, 1.0)  # 0=new, 1=full for this observer

        ax.add_patch(Circle((0.0, 0.0), 1.0, facecolor="#2f3338", edgecolor="none", zorder=3))
        sun_angle_td = np.degrees(np.arctan2(sun_xy_unit_td[1], sun_xy_unit_td[0]))
        ax.add_patch(Wedge((0.0, 0.0), 1.0, sun_angle_td - 90.0, sun_angle_td + 90.0,
                           facecolor="#d7d7d7", edgecolor="none", zorder=4))
        ellipse_width_td = 2.0 * abs(2.0 * phase_k_td - 1.0)
        if ellipse_width_td > 1e-3:
            ellipse_td = Ellipse((0.0, 0.0), width=ellipse_width_td, height=2.0,
                                 angle=sun_angle_td,
                                 facecolor=("#d7d7d7" if phase_k_td >= 0.5 else "#2f3338"),
                                 edgecolor="none", zorder=5)
            ax.add_patch(ellipse_td)
        ax.add_patch(Circle((0.0, 0.0), 1.0, facecolor="none", edgecolor="#e0e0e0", linewidth=1.0, zorder=6))

        # Earth direction marker (from Moon toward Earth) in top-down moon-only view
        earth_dir_td = -moon_rel_eci_km
        earth_xy_view_td = np.array([np.dot(earth_dir_td, right_td), np.dot(earth_dir_td, up_td)])
        earth_xy_norm_td = np.linalg.norm(earth_xy_view_td)
        if earth_xy_norm_td < 1e-9:
            earth_xy_unit_td = np.array([1.0, 0.0])
        else:
            earth_xy_unit_td = earth_xy_view_td / earth_xy_norm_td

        ax.annotate(
            "",
            xy=(1.25 * earth_xy_unit_td[0], 1.25 * earth_xy_unit_td[1]),
            xytext=(0.85 * earth_xy_unit_td[0], 0.85 * earth_xy_unit_td[1]),
            arrowprops=dict(arrowstyle="->", color="#4ea1ff", lw=1.8),
            zorder=7,
        )
        ax.text(1.28 * earth_xy_unit_td[0], 1.28 * earth_xy_unit_td[1], "Earth", color="#4ea1ff", fontsize=9,
                ha="center", va="center")

        ax.set_aspect("equal")
        ax.set_xlim(-1.5, 1.5)
        ax.set_ylim(-1.5, 1.5)
        ax.axis("off")
        ax.set_title("Moon As Seen From Above")

        # 5. Sun as seen from Earth (tile 1,2): accurate angular sizes/positions for eclipse
        ax = self.ax_sun_from_earth
        ax.clear()
        # View direction is Earth -> Sun. Build an orthonormal sky basis.
        sun_vec = sun_helio_au - earth_helio_au  # Earth -> Sun (AU)
        moon_vec = moon_rel_eci_km                # Earth -> Moon (km)
        sun_dist_km = float(np.linalg.norm(sun_vec) * AU_KM)
        moon_dist_km = float(np.linalg.norm(moon_vec))
        view = sun_vec / (np.linalg.norm(sun_vec) + 1e-12)
        # Use ecliptic north as "up" reference for stable plot orientation
        up_ref = np.array([0.0, 0.0, 1.0])
        right = np.cross(view, up_ref)
        if np.linalg.norm(right) < 1e-9:
            up_ref = np.array([0.0, 1.0, 0.0])
            right = np.cross(view, up_ref)
        right /= (np.linalg.norm(right) + 1e-12)
        up = np.cross(right, view)
        up /= (np.linalg.norm(up) + 1e-12)

        # Angular radii (radians -> degrees) as seen from Earth
        sun_radius_km = 695700.0
        sun_ang_deg = np.degrees(np.arctan2(sun_radius_km, sun_dist_km))
        moon_ang_deg = np.degrees(np.arctan2(MOON_RADIUS_KM, moon_dist_km))

        # Moon apparent position relative to Sun center in this sky projection.
        moon_unit = moon_vec / (moon_dist_km + 1e-12)
        moon_x = float(np.dot(moon_unit, right))
        moon_y = float(np.dot(moon_unit, up))
        moon_z = float(np.dot(moon_unit, view))
        # Tangent-plane projection onto the Sun-centered sky view (small-angle safe here)
        if abs(moon_z) > 1e-8:
            moon_off_x_deg = np.degrees(np.arctan2(moon_x, moon_z))
            moon_off_y_deg = np.degrees(np.arctan2(moon_y, moon_z))
        else:
            moon_off_x_deg = 999.0
            moon_off_y_deg = 999.0

        # Normalize display so Sun matches moon-plot disk size (radius 1.0),
        # while preserving true angular size ratio and position for eclipse accuracy.
        display_scale = 1.0 / (sun_ang_deg + 1e-12)
        sun_r = sun_ang_deg * display_scale
        moon_r = moon_ang_deg * display_scale
        moon_off_x = moon_off_x_deg * display_scale
        moon_off_y = moon_off_y_deg * display_scale

        # Sun disk (fixed at center)
        ax.add_patch(Circle((0.0, 0.0), sun_r, facecolor="#ffcc33", edgecolor="#ff9900", lw=1.2, zorder=2))
        # Moon disk (dark silhouette). Position/size use actual angular geometry from ephemeris distances.
        moon_in_front = moon_z > 0
        ax.add_patch(Circle((moon_off_x, moon_off_y), moon_r,
                            facecolor="#20242b" if moon_in_front else "#555555",
                            edgecolor="#6f6f6f", lw=0.8, alpha=0.98, zorder=4))

        sep_deg = float(np.hypot(moon_off_x_deg, moon_off_y_deg))
        sep = float(np.hypot(moon_off_x, moon_off_y))
        lim = max(1.5, 0.6 * display_scale)
        if sep_deg < sun_ang_deg * 6:
            lim = max(lim, sep + moon_r * 1.8, sun_r * 1.3)
        lim = min(max(lim, 1.2), 8.0 * display_scale)
        ax.set_xlim(-lim, lim)
        ax.set_ylim(-lim, lim)
        ax.set_aspect("equal")
        ax.axis("off")
        ax.set_title("Sun As Seen From Earth")

        visual_kind = self._eclipse_kind or self._visual_eclipse_kind
        if visual_kind is not None and self._eclipse_blend > 0.02:
            eclipse_text = "SOLAR ECLIPSE" if visual_kind == "solar" else "LUNAR ECLIPSE"
            eclipse_text_color = (
                "#7a0000" if self._eclipse_blend < 0.45 else "#f2d6cf"
            )
            ax.text(0.5, 0.99, eclipse_text, transform=ax.transAxes, ha="center", va="top",
                    fontsize=13, color=eclipse_text_color, weight="heavy", zorder=10)

        if moon_in_front:
            if sep_deg <= abs(sun_ang_deg - moon_ang_deg):
                kind = "Total" if moon_ang_deg >= sun_ang_deg else "Annular"
            elif sep_deg < (sun_ang_deg + moon_ang_deg):
                kind = "Partial Eclipse"
            else:
                kind = "No overlap"
            ax.text(0.5, 0.90, kind, transform=ax.transAxes, ha="center", va="top",
                    fontsize=9, color="#7a0000" if kind != "No overlap" else "#444444", weight="bold")

        # 5. Earth sun-side only view (2D) with moon shadow intersection on Earth's plane
        ax = self.ax_earth_shadow
        ax.clear()
        right_s, up_s, _n_s = self._sun_facing_basis(sun_dir_eci)

        km_to_miles = 0.621371

        # Earth disk (sun-facing side only)
        earth_radius_mi = EARTH_RADIUS_KM * km_to_miles
        ax.add_patch(Circle((0, 0), earth_radius_mi, facecolor="#5fa8ff", edgecolor="#dcefff", linewidth=1.2, zorder=2, label="Earth (sun side)"))
        ax.axhline(0, color="white", lw=0.4, alpha=0.2)
        ax.axvline(0, color="white", lw=0.4, alpha=0.2)

        # Moon shadow center on plane perpendicular to Sun direction (parallel-ray approximation)
        shadow_x = float(np.dot(moon_rel_eci_km, right_s)) * km_to_miles
        shadow_y = float(np.dot(moon_rel_eci_km, up_s)) * km_to_miles

        # Record tail history (recent past positions)
        if self._last_shadow_history_time != self.sim_time:
            self.shadow_history.append((self.sim_time, shadow_x, shadow_y, bool(self._in_eclipse)))
            self._last_shadow_history_time = self.sim_time

        # Keep only the last 60 days of tail history
        cutoff = self.sim_time - timedelta(days=60)
        while self.shadow_history and self.shadow_history[0][0] < cutoff:
            self.shadow_history.popleft()
        while self.shadow_history and self.shadow_history[-1][0] > self.sim_time:
            self.shadow_history.pop()

        # Tail showing recent past moon shadow positions (last 60 days)
        if len(self.shadow_history) > 1:
            pts = np.array([(p[1], p[2]) for p in self.shadow_history], dtype=float)
            flags = [bool(p[3]) for p in self.shadow_history]
            npts = len(pts)
            for i in range(1, npts):
                alpha = 0.05 + 0.70 * (i / (npts - 1))
                color = "#b03a1f" if flags[i] else "#7a7a7a"
                ax.plot(pts[i - 1:i + 1, 0], pts[i - 1:i + 1, 1], color=color, lw=1.8, alpha=alpha, zorder=3)
            # Emphasize older-to-newer points subtly
            ax.scatter(pts[:, 0], pts[:, 1], s=6, color="#666666", alpha=0.25, zorder=3)

        # Circle where moon shadow intersects Earth's plane (shadow footprint proxy)
        moon_radius_mi = MOON_RADIUS_KM * km_to_miles
        ax.add_patch(Circle((shadow_x, shadow_y), moon_radius_mi, facecolor="#a6a6a6", edgecolor="#e0e0e0",
                            alpha=0.85, linewidth=1.0, zorder=4, label="Moon shadow"))

        # Zoom to include Earth and current moon shadow (no upper cap; can zoom in/out with shadow).
        pad = max(moon_radius_mi * 2.0, earth_radius_mi * 0.2)
        lim = max(
            earth_radius_mi + pad,
            abs(shadow_x) + moon_radius_mi + pad,
            abs(shadow_y) + moon_radius_mi + pad,
        )
        ax.set_xlim(-lim, lim)
        ax.set_ylim(-lim, lim)
        ax.set_aspect("equal")
        ax.set_facecolor("#0b0f19")
        ax.axis("off")
        ax.text(0, earth_radius_mi + pad * 0.12, "Earth", ha="center", va="bottom",
                color="#4ea1ff", fontsize=10, weight="bold", zorder=6)
        ax.text(shadow_x, shadow_y + moon_radius_mi + pad * 0.12, "Moon", ha="center", va="bottom",
                color="black", fontsize=10, weight="bold", zorder=6)

        # Apply eclipse tint after all axes are rebuilt (covers full GUI/plot backgrounds).
        self._set_eclipse_visual(self._in_eclipse, self._eclipse_kind)
        if (self._in_eclipse and self._eclipse_blend < 0.99) or (
            not self._in_eclipse and self._eclipse_blend > 0.01
        ):
            if not self._eclipse_visual_timer.isActive():
                self._eclipse_visual_timer.start()
        self.canvas.draw_idle()

    @staticmethod
    def _draw_shadow(ax, center_xy, radius_km: float, sun_dir_xy: np.ndarray, length: float, label: str = None, *, visual_radius: float | None = None):
        """Draw a simple 2D umbra-like shadow as a grey rectangle away from the Sun."""
        d = np.array([-sun_dir_xy[0], -sun_dir_xy[1]], dtype=float)
        norm = np.linalg.norm(d)
        if norm < 1e-9:
            return
        d /= norm
        # Perpendicular vector
        p = np.array([-d[1], d[0]])

        # For ECI/km plots use an exaggerated radius for visibility; for AU/top-down pass visual_radius.
        vis_r = visual_radius if visual_radius is not None else max(radius_km * 5.0, radius_km + 500.0)
        c = np.array(center_xy, dtype=float)
        # Start at the body's anti-sun limb
        base_center = c + d * vis_r
        p1 = base_center + p * vis_r
        p2 = base_center - p * vis_r
        p3 = p2 + d * length
        p4 = p1 + d * length
        shadow = Polygon([p1, p2, p3, p4], closed=True, color="#6e6e6e", alpha=0.35, zorder=1, label=label)
        ax.add_patch(shadow)

    @staticmethod
    def _draw_half_shadow(ax, center_xy, radius, sun_dir_xy: np.ndarray, light_color: str, zorder: int = 5):
        """Draw a simple day/night split: lit side toward Sun, dark side away from Sun."""
        d = np.array(sun_dir_xy, dtype=float)
        norm = np.linalg.norm(d)
        if norm < 1e-9:
            d = np.array([1.0, 0.0])
        else:
            d /= norm
        sun_angle = np.degrees(np.arctan2(d[1], d[0]))

        # Base dark disk (night side)
        ax.add_patch(Circle(center_xy, radius, facecolor="#3a3a3a", edgecolor="black", linewidth=0.4, zorder=zorder))
        # Lit hemisphere facing the Sun
        ax.add_patch(
            Wedge(
                center_xy,
                radius,
                sun_angle - 90.0,
                sun_angle + 90.0,
                facecolor=light_color,
                edgecolor="none",
                alpha=0.95,
                zorder=zorder + 0.1,
            )
        )

    @staticmethod
    def _style_limb_ax(ax, title: str, sun_vec: np.ndarray):
        ax.set_xlim(-1.5, 1.5)
        ax.set_ylim(-1.5, 1.5)
        ax.set_aspect("equal")
        ax.set_facecolor("#0b0f19")
        ax.set_title(title)
        ax.set_xticks([])
        ax.set_yticks([])
        ax.text(-1.42, 1.28, f"Sun X={sun_vec[0]:+.2f} Y={sun_vec[1]:+.2f} Z={sun_vec[2]:+.2f}", color="gold", fontsize=8)


if __name__ == "__main__":
    app = QApplication(sys.argv)
    win = OrbitalExplorer()
    win.showMaximized()
    sys.exit(app.exec())


