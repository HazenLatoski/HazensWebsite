(() => {
  "use strict";

  const AU_KM = 149597870.7;
  const EARTH_RADIUS_KM = 6378.137;
  const MOON_RADIUS_KM = 1737.4;
  const SUN_RADIUS_KM = 695700;
  const LUNAR_DAYS = 27.321661;
  const EPOCH = new Date("2026-12-19T15:39:00Z");
  const Astronomy = window.Astronomy;
  const CITY_NAMES = {
    "America/New_York": "NYC (New York)",
    "America/Chicago": "CHI (Chicago)",
    "America/Denver": "DEN (Denver)",
    "America/Los_Angeles": "LAX (Los Angeles)"
  };
  const solarEclipses = [
    ["2/6/27", "2027-02-06"], ["8/2/27", "2027-08-02"],
    ["1/26/28", "2028-01-26"], ["7/22/28", "2028-07-22"]
  ];
  const lunarEclipses = [
    ["1/12/28", "2028-01-12"], ["7/6/28", "2028-07-06"],
    ["12/31/28", "2028-12-31"], ["6/26/29", "2029-06-26"]
  ];
  const canvases = {
    moonTop: document.querySelector("#moon-top-view"),
    sun: document.querySelector("#sun-view"),
    moonEarth: document.querySelector("#moon-earth-view"),
    top: document.querySelector("#top-orbit-view"),
    side: document.querySelector("#side-orbit-view"),
    shadow: document.querySelector("#earth-shadow-view")
  };
  const dateInput = document.querySelector("#time-input");
  const citySelect = document.querySelector("#city-select");
  const status = document.querySelector("#orbital-status");
  let simTime = new Date(EPOCH);
  let playing = false;
  let previousFrame = 0;
  let shadowTrail = [];
  let shadowTrailBucket = null;
  let solarEclipseTheme = null;
  let solarEclipseActive = false;
  let solarPaletteSignature = "";
  let playbackMode = null;
  let eclipseJustConcluded = false;

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (v) => Math.hypot(v[0], v[1], v[2]);
  const unit = (v) => {
    const n = norm(v) || 1;
    return v.map((x) => x / n);
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const scaleVector = (v, s) => v.map((x) => x * s);

  function diskCoverage(sunVector, moonVector) {
    const sunDistance = norm(sunVector);
    const moonDistance = norm(moonVector);
    if (sunDistance <= SUN_RADIUS_KM || moonDistance <= MOON_RADIUS_KM) return 0;

    const sunDirection = unit(sunVector);
    const moonDirection = unit(moonVector);
    const separation = Math.acos(clamp(dot(sunDirection, moonDirection), -1, 1));
    const sunRadius = Math.atan2(SUN_RADIUS_KM, sunDistance);
    const moonRadius = Math.atan2(MOON_RADIUS_KM, moonDistance);

    if (separation >= sunRadius + moonRadius) return 0;
    if (separation <= Math.abs(sunRadius - moonRadius)) {
      return moonRadius >= sunRadius ? 1 : (moonRadius / sunRadius) ** 2;
    }

    const sunAngle = Math.acos(clamp(
      (separation ** 2 + sunRadius ** 2 - moonRadius ** 2) /
      (2 * separation * sunRadius), -1, 1
    ));
    const moonAngle = Math.acos(clamp(
      (separation ** 2 + moonRadius ** 2 - sunRadius ** 2) /
      (2 * separation * moonRadius), -1, 1
    ));
    const triangleArea = 0.5 * Math.sqrt(Math.max(0,
      (-separation + sunRadius + moonRadius) *
      (separation + sunRadius - moonRadius) *
      (separation - sunRadius + moonRadius) *
      (separation + sunRadius + moonRadius)
    ));
    const overlap = sunRadius ** 2 * sunAngle + moonRadius ** 2 * moonAngle - triangleArea;
    return clamp(overlap / (Math.PI * sunRadius ** 2), 0, 1);
  }

  function bestSolarEclipseView(earthHelioAu, moonGeoKm) {
    const sunFromEarth = scaleVector(earthHelioAu, -AU_KM);
    const shadowDirection = unit(moonGeoKm.map((v, i) => v - sunFromEarth[i]));
    const distanceAlongAxis = -dot(moonGeoKm, shadowDirection);
    if (distanceAlongAxis <= 0) return { coverage: 0, observer: [0, 0, 0] };

    const closestAxisPoint = moonGeoKm.map((v, i) =>
      v + shadowDirection[i] * distanceAlongAxis
    );
    const missDistance = norm(closestAxisPoint);
    let observer;
    if (missDistance <= EARTH_RADIUS_KM) {
      const chord = Math.sqrt(EARTH_RADIUS_KM ** 2 - missDistance ** 2);
      observer = closestAxisPoint.map((v, i) => v - shadowDirection[i] * chord);
    } else {
      if (missDistance === 0) return { coverage: 0, observer: [0, 0, 0] };
      observer = scaleVector(closestAxisPoint, EARTH_RADIUS_KM / missDistance);
    }

    const localSun = sunFromEarth.map((v, i) => v - observer[i]);
    if (dot(localSun, observer) <= 0) return { coverage: 0, observer: [0, 0, 0] };
    const localMoon = moonGeoKm.map((v, i) => v - observer[i]);
    return { coverage: diskCoverage(localSun, localMoon), observer };
  }

  function isLunarEclipse(earthHelioAu, moonGeoKm) {
    const moonHelioAu = add(earthHelioAu, scaleVector(moonGeoKm, 1 / AU_KM));
    const sunEarthDistanceAu = norm(earthHelioAu);
    const sunEarthDistance2 = dot(earthHelioAu, earthHelioAu);
    if (sunEarthDistance2 < 1e-18) return false;

    const moonProjection = dot(moonHelioAu, earthHelioAu) / sunEarthDistance2;
    if (moonProjection <= 1) return false;

    const shadowAxis = scaleVector(earthHelioAu, moonProjection);
    const axisMissKm = norm(moonHelioAu.map((v, i) => v - shadowAxis[i])) * AU_KM;
    const moonBeyondEarthKm = (moonProjection - 1) * sunEarthDistanceAu * AU_KM;
    const sunEarthDistanceKm = sunEarthDistanceAu * AU_KM;
    const penumbraRadiusKm = EARTH_RADIUS_KM +
      moonBeyondEarthKm * (SUN_RADIUS_KM + EARTH_RADIUS_KM) / sunEarthDistanceKm;
    return axisMissKm <= penumbraRadiusKm + MOON_RADIUS_KM;
  }

  function mixHex(start, finish, amount) {
    const parse = (hex) => hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16));
    const from = parse(start), to = parse(finish);
    return `#${from.map((value, i) => Math.round(value + (to[i] - value) * amount)
      .toString(16).padStart(2, "0")).join("")}`;
  }

  function solarPalette(coverage) {
    const redStage = clamp(coverage / 0.4, 0, 1);
    const blackStage = clamp((coverage - 0.4) / 0.6, 0, 1);
    const ramp = (normal, red, black) => mixHex(mixHex(normal, red, redStage), black, blackStage);
    return {
      background: ramp("#f6f8fb", "#a52e20", "#000000"),
      surface: ramp("#ffffff", "#87251c", "#0b0f19"),
      inset: ramp("#fbfcfe", "#7d211a", "#111721"),
      text: ramp("#1f2a37", "#fff0ec", "#f2f4f7"),
      muted: ramp("#5b6776", "#f0c9c1", "#c1c8d0"),
      border: ramp("#dbe4ee", "#c65a49", "#343b45"),
      input: ramp("#ffffff", "#6f2018", "#111721"),
      primary: ramp("#2f6f62", "#641a14", "#245d8c"),
      canvas: ramp("#ffffff", "#8f291f", "#0b0f19")
    };
  }

  function stateAt(date) {
    if (!Astronomy) throw new Error("Astronomy Engine did not load.");
    const time = Astronomy.MakeTime(date);
    const rotation = Astronomy.Rotation_EQJ_ECL(time);
    const earthEqj = Astronomy.HelioVector(Astronomy.Body.Earth, time);
    const moonEqj = Astronomy.GeoMoonState(time);
    const earthEcl = Astronomy.RotateVector(rotation, earthEqj);
    const moonStateEcl = Astronomy.RotateState(rotation, moonEqj);
    const earth = [earthEcl.x, earthEcl.y, earthEcl.z];
    const moon = [moonStateEcl.x, moonStateEcl.y, moonStateEcl.z].map((v) => v * AU_KM);
    const moonVelocity = [moonStateEcl.vx, moonStateEcl.vy, moonStateEcl.vz]
      .map((v) => v * AU_KM / 86400);
    const moonOrbitI = unit(moon);
    const moonOrbitNormal = unit(cross(moon, moonVelocity));
    const moonOrbitJ = unit(cross(moonOrbitNormal, moonOrbitI));
    const sunDirection = unit(scaleVector(earth, -1));
    const moonDirection = unit(moon);
    const moonPhase = clamp((1 - dot(sunDirection, moonDirection)) / 2, 0, 1);
    // Top-down observer looks along the ecliptic normal, not along the Earth–Moon line.
    const moonPhaseTop = clamp((1 - dot(sunDirection, [0, 0, -1])) / 2, 0, 1);
    const solarView = bestSolarEclipseView(earth, moon);
    const solarCoverage = solarView.coverage;
    const solarEclipse = solarCoverage > 0;
    const lunarEclipse = !solarEclipse && isLunarEclipse(earth, moon);
    const eclipse = solarEclipse ? "solar" : lunarEclipse ? "lunar" : null;
    const moonCycleDay = (Math.atan2(moon[1], moon[0]) + 2 * Math.PI) % (2 * Math.PI) /
      (2 * Math.PI) * LUNAR_DAYS;
    return {
      earth, moon, moonOrbitI, moonOrbitJ, sunDirection, moonDirection,
      moonPhase, moonPhaseTop, moonCycleDay, solarCoverage,
      solarObserver: solarView.observer, eclipse
    };
  }

  function prepare(canvas, background = null) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = background || (solarEclipseTheme ? solarEclipseTheme.canvas : "#fff");
    ctx.fillRect(0, 0, width, height);
    return { ctx, w: width, h: height, unit: Math.min(width, height) / 4.5 };
  }

  function circle(ctx, x, y, r, fill, stroke = null, lineWidth = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function drawLitBody(ctx, x, y, radius, sunVector, color, dark = "#30343a", outline = "#d9dfe5") {
    const sunAngle = Math.atan2(-sunVector[1], sunVector[0]);
    circle(ctx, x, y, radius, dark);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, radius, sunAngle - Math.PI / 2, sunAngle + Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
    if (outline) circle(ctx, x, y, radius, "transparent", outline, 0.8);
  }

  function drawPhase(ctx, x, y, radius, phase, sunVector) {
    circle(ctx, x, y, radius, "#2f3338", "#e0e0e0", 1);
    const angle = Math.atan2(-sunVector[1], sunVector[0]);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, radius, angle - Math.PI / 2, angle + Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = "#d7d7d7";
    ctx.fill();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const ellipseWidth = 2 * radius * Math.abs(2 * phase - 1);
    if (ellipseWidth > 0.5) {
      ctx.beginPath();
      ctx.ellipse(0, 0, ellipseWidth / 2, radius, 0, 0, Math.PI * 2);
      ctx.fillStyle = phase >= 0.5 ? "#d7d7d7" : "#2f3338";
      ctx.fill();
    }
    ctx.restore();
    circle(ctx, x, y, radius, "transparent", "#e0e0e0", 1);
  }

  function drawMoonTop(state) {
    const { ctx, w, h, unit: s } = prepare(canvases.moonTop);
    const cx = w / 2, cy = h / 2, radius = s * 0.82;
    drawPhase(ctx, cx, cy, radius, state.moonPhaseTop, [state.sunDirection[0], state.sunDirection[1]]);
    const earthDirection = [-state.moon[0], -state.moon[1], -state.moon[2]];
    drawDirectionArrow(ctx, cx, cy, radius, [earthDirection[0], earthDirection[1]], "#4ea1ff", "Earth");
    drawDirectionArrow(ctx, cx, cy, radius, [state.sunDirection[0], state.sunDirection[1]], "#d29416", "Sun");
  }

  function drawDirectionArrow(ctx, cx, cy, radius, direction, color, labelText, endScale = 1.32) {
    const length = Math.hypot(direction[0], direction[1]) || 1;
    const ux = direction[0] / length;
    const uy = -direction[1] / length;
    const startRadius = radius * 0.84;
    const endRadius = radius * endScale;
    const sx = cx + ux * startRadius;
    const sy = cy + uy * startRadius;
    const ex = cx + ux * endRadius;
    const ey = cy + uy * endRadius;
    const headLength = 7;
    const headWidth = 4;
    const bx = ex - ux * headLength;
    const by = ey - uy * headLength;
    const px = -uy, py = ux;

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(bx + px * headWidth, by + py * headWidth);
    ctx.lineTo(bx - px * headWidth, by - py * headWidth);
    ctx.closePath();
    ctx.fill();

    if (labelText) {
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(labelText, ex + ux * 13, ey + uy * 13 + 4);
    }
  }

  function drawMoonEarth(state) {
    const { ctx, w, h, unit: s } = prepare(canvases.moonEarth);
    drawPhase(ctx, w / 2, h / 2, s * 0.82, state.moonPhase, [state.sunDirection[0], state.sunDirection[1]]);
    ctx.fillStyle = state.solarCoverage > 0.4 ? "#e1e6eb" : "#53606c";
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "center";
    const phaseName = state.moonPhase < 0.08 ? "New Moon" :
      state.moonPhase < 0.45 ? "Waxing / Waning Crescent" :
      state.moonPhase < 0.55 ? "Quarter Moon" :
      state.moonPhase < 0.92 ? "Gibbous Moon" : "Full Moon";
    ctx.fillText(phaseName, w / 2, h - 13);
  }

  function drawEclipseWaves(ctx, cx, cy, bodyRadius, w, h) {
    const minDimension = Math.min(w, h);
    const firstRadius = bodyRadius + Math.max(7, bodyRadius * 0.1);
    const lastRadius = Math.min(minDimension * 0.44, bodyRadius * 2.15);
    const ringCount = 8;
    const visibleRings = 4;
    const spacing = (lastRadius - firstRadius) / (ringCount - 1);
    if (spacing <= 1) return;

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";
    for (let ring = 0; ring < visibleRings; ring += 1) {
      const baseRadius = firstRadius + ring * spacing;
      const amplitude = Math.min(3.2, spacing * 0.24);
      const lobes = 5 + (ring % 4);
      const phase = simTime.getTime() / 90000 + ring * 0.63;
      const color = ring % 2
        ? "rgba(183, 142, 255, 0.82)"
        : "rgba(235, 243, 255, 0.88)";

      ctx.beginPath();
      for (let step = 0; step <= 360; step += 1) {
        const angle = (step / 360) * Math.PI * 2;
        const wave = Math.sin(angle * lobes + phase) * amplitude +
          Math.sin(angle * (lobes + 3) - phase * 0.7) * amplitude * 0.38;
        const radius = baseRadius + wave;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        if (step === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = color;
      ctx.lineWidth = ring % 3 === 0 ? 1.6 : 1.1;
      ctx.shadowColor = ring % 2 ? "#a46cff" : "#cfe2ff";
      ctx.shadowBlur = 9;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSun(state) {
    const { ctx, w, h, unit: s } = prepare(canvases.sun);
    const sunVector = scaleVector(state.earth, -AU_KM)
      .map((v, i) => v - state.solarObserver[i]);
    const moonVector = state.moon.map((v, i) => v - state.solarObserver[i]);
    const view = unit(sunVector);
    let right = cross(view, [0, 0, 1]);
    if (norm(right) < 1e-8) right = [1, 0, 0];
    right = unit(right);
    const up = unit(cross(right, view));
    const moonUnit = unit(moonVector);
    const moonDepth = dot(moonUnit, view);
    const sunAngleRadius = Math.atan2(SUN_RADIUS_KM, norm(sunVector));
    const moonAngleRadius = Math.atan2(MOON_RADIUS_KM, norm(moonVector));
    const sunR = s * 0.76;
    const moonR = sunR * moonAngleRadius / sunAngleRadius;
    const xOff = Math.atan2(dot(moonUnit, right), moonDepth || 1e-8) / sunAngleRadius * sunR;
    const yOff = -Math.atan2(dot(moonUnit, up), moonDepth || 1e-8) / sunAngleRadius * sunR;
    const cx = w / 2, cy = h / 2;
    if (state.solarCoverage >= 0.9999) {
      const eclipseRadius = Math.max(sunR, Math.hypot(xOff, yOff) + moonR);
      drawEclipseWaves(ctx, cx, cy, eclipseRadius, w, h);
    }
    circle(ctx, cx, cy, sunR, "#ffcc33", "#ff9900", 1.4);
    circle(ctx, cx + xOff, cy + yOff, moonR, moonDepth > 0 ? "#20242b" : "#555", "#747474", 0.8);
    if (state.eclipse) {
      ctx.fillStyle = state.solarCoverage > 0.4 ? "#f2d6cf" :
        state.eclipse === "solar" ? "#8d1d13" : "#a53424";
      ctx.font = "800 12px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${state.eclipse.toUpperCase()} ECLIPSE`, cx, 20);
    }
    ctx.fillStyle = state.solarCoverage > 0.4 ? "#e1e6eb" : "#4a525b";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`Maximum Sun coverage: ${(state.solarCoverage * 100).toFixed(1)}%`, cx, h - 12);
  }

  function drawShadow(ctx, x, y, direction, length, radius) {
    const d = Math.hypot(direction[0], direction[1]) || 1;
    const dx = -direction[0] / d, dy = -direction[1] / d;
    const px = -dy, py = dx;
    const bx = x + dx * radius, by = y + dy * radius;
    ctx.beginPath();
    ctx.moveTo(bx + px * radius, by + py * radius);
    ctx.lineTo(bx - px * radius, by - py * radius);
    ctx.lineTo(bx - px * radius + dx * length, by - py * radius + dy * length);
    ctx.lineTo(bx + px * radius + dx * length, by + py * radius + dy * length);
    ctx.closePath();
    ctx.fillStyle = "rgba(80, 85, 95, 0.26)";
    ctx.fill();
  }

  function drawTopOrbit(state) {
    const { ctx, w, h, unit: s } = prepare(canvases.top);
    const cx = w / 2, cy = h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, -s);
    const earth = state.earth;
    const moonVis = state.moon.map((v) => v / AU_KM * 120);
    const moon = [earth[0] + moonVis[0], earth[1] + moonVis[1]];

    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.setLineDash([5 / s, 5 / s]);
    ctx.strokeStyle = "rgba(110, 118, 128, 0.62)";
    ctx.lineWidth = 0.8 / s;
    ctx.stroke();
    ctx.setLineDash([]);

    const moonOrbitRadius = (norm(state.moon) / AU_KM) * 120;
    ctx.beginPath();
    for (let i = 0; i <= 160; i += 1) {
      const angle = (i / 160) * Math.PI * 2;
      const relative = state.moonOrbitI.map((v, axis) =>
        (v * Math.cos(angle) + state.moonOrbitJ[axis] * Math.sin(angle)) * moonOrbitRadius
      );
      const x = earth[0] + relative[0];
      const y = earth[1] + relative[1];
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.setLineDash([2 / s, 4 / s]);
    ctx.strokeStyle = "rgba(130, 138, 148, 0.7)";
    ctx.lineWidth = 1 / s;
    ctx.stroke();
    ctx.setLineDash([]);

    drawShadow(ctx, moon[0], moon[1], [-moon[0], -moon[1]], 0.42, 0.025);
    drawLitBody(ctx, earth[0], earth[1], 0.07, [-earth[0], -earth[1]], "#4ea1ff", "#202a35", null);
    drawLitBody(ctx, moon[0], moon[1], 0.05, [-moon[0], -moon[1]], "#d8d8d8", "#30343a", null);
    circle(ctx, 0, 0, 0.105, "#ffcc33", "#ff9900", 1 / s);
    ctx.restore();
    label(ctx, "Sun", w / 2, h / 2 + s * 0.2, state.solarCoverage > 0.4 ? "#ffe083" : "#7a5a00");
    label(ctx, "Earth", cx + state.earth[0] * s, cy - state.earth[1] * s + 15, state.solarCoverage > 0.4 ? "#8bc6ff" : "#347db8");
    label(ctx, "Moon", cx + (state.earth[0] + state.moon[0] / AU_KM * 120) * s, cy - (state.earth[1] + state.moon[1] / AU_KM * 120) * s - 10, state.solarCoverage > 0.4 ? "#e4e6eb" : "#60666e");
  }

  function label(ctx, text, x, y, color = "#515963") {
    ctx.fillStyle = color;
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, x, y);
  }

  function drawSideOrbit(state) {
    const { ctx, w, h, unit: s } = prepare(canvases.side);
    const cy = h / 2;
    const sx = w / 2 - s * 0.8;
    const ex = sx + s;
    const moonScale = 120 / AU_KM;
    const moonX = ex + (state.moon[0] * state.earth[0] + state.moon[1] * state.earth[1]) * moonScale * s;
    const moonZ = state.moon[2] * moonScale * 5 * s;
    ctx.beginPath();
    ctx.ellipse(sx + s * 0.35, cy, s * 1.17, s * 0.19, 0, 0, Math.PI * 2);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "#a5a9ae";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.ellipse(ex, cy, s * 0.31, s * 0.18, -0.1, 0, Math.PI * 2);
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = "#b8bec5";
    ctx.stroke();
    ctx.setLineDash([]);
    drawShadow(ctx, moonX, cy - moonZ, [sx - moonX, 0], s * 0.38, s * 0.025);
    circle(ctx, sx, cy, s * 0.105, "#ffcc33", "#ff9900", 1);
    drawLitBody(ctx, ex, cy, s * 0.047, [sx - ex, 0], "#4ea1ff");
    drawLitBody(ctx, moonX, cy - moonZ, s * 0.023, [sx - moonX, moonZ], "#d8d8d8");
    label(ctx, "Sun", sx, cy + s * 0.21, state.solarCoverage > 0.4 ? "#ffe083" : "#7a5a00");
    label(ctx, "Earth", ex, cy + s * 0.21, state.solarCoverage > 0.4 ? "#8bc6ff" : "#347db8");
    label(ctx, "Moon", moonX, cy - moonZ - s * 0.09, state.solarCoverage > 0.4 ? "#e4e6eb" : "#60666e");
  }

  function projectedShadow(date) {
    const state = stateAt(date);
    const view = state.sunDirection;
    const right = unit(cross([0, 0, 1], view));
    const up = unit(cross(view, right));
    return [dot(state.moon, right), dot(state.moon, up)];
  }

  function drawEarthShadow(state) {
    const { ctx, w, h } = prepare(canvases.shadow, "#0b0f19");
    const cx = w / 2, cy = h / 2;
    const right = unit(cross([0, 0, 1], state.sunDirection));
    const up = unit(cross(state.sunDirection, right));
    const shadowPosition = [dot(state.moon, right), dot(state.moon, up)];
    const earthRadiusMi = EARTH_RADIUS_KM * 0.621371;
    const moonRadiusMi = MOON_RADIUS_KM * 0.621371;
    const shadowXMi = shadowPosition[0] * 0.621371;
    const shadowYMi = shadowPosition[1] * 0.621371;
    const pad = Math.max(moonRadiusMi * 2, earthRadiusMi * 0.2);
    const limit = Math.max(
      earthRadiusMi + pad,
      Math.abs(shadowXMi) + moonRadiusMi + pad,
      Math.abs(shadowYMi) + moonRadiusMi + pad
    );
    const s = Math.min(w, h) / (2 * limit);
    const earthR = EARTH_RADIUS_KM * s;
    const moonR = MOON_RADIUS_KM * s;
    const trailBucket = Math.floor(simTime.getTime() / (2 * 86400000));
    if (shadowTrail.length < 2 || shadowTrailBucket !== trailBucket) {
      shadowTrail = [];
      for (let d = 60; d >= 0; d -= 2) shadowTrail.push(projectedShadow(new Date(simTime.getTime() - d * 86400000)));
      shadowTrailBucket = trailBucket;
    }
    ctx.strokeStyle = "rgba(160, 170, 182, .3)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    shadowTrail.forEach((point, i) => {
      const x = cx + point[0] * s;
      const y = cy - point[1] * s;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    circle(ctx, cx, cy, earthR, "#5fa8ff", "#dcefff", 1.2);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, earthR, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(255,255,255,.2)";
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(cx - earthR, cy); ctx.lineTo(cx + earthR, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - earthR); ctx.lineTo(cx, cy + earthR); ctx.stroke();
    ctx.restore();
    const shadowX = cx + shadowXMi * s;
    const shadowY = cy - shadowYMi * s;
    circle(ctx, shadowX, shadowY, moonR, "#a6a6a6", "#e0e0e0", 1);
    ctx.fillStyle = "#d8e8f7";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Earth", cx, cy - earthR - 7);
    ctx.fillStyle = "#f3f5f7";
    ctx.fillText("Moon", shadowX, shadowY - moonR - 5);
  }

  function render() {
    const state = stateAt(simTime);
    setSolarEclipseScreen(state.solarCoverage);
    if (state.solarCoverage > 0 && playing) playbackMode = "solar-eclipse";
    if (state.eclipse === "lunar" && playing) {
      playing = false;
      playbackMode = null;
      previousFrame = 0;
    }
    drawMoonTop(state);
    drawSun(state);
    drawMoonEarth(state);
    drawTopOrbit(state);
    drawSideOrbit(state);
    drawEarthShadow(state);
    updateDateLabels(state);
    status.textContent = state.eclipse === "solar"
      ? `Solar eclipse · ${playing ? "1 simulated min/s" : "paused"} · ${(state.solarCoverage * 100).toFixed(1)}% coverage`
      : state.eclipse === "lunar"
        ? "Lunar eclipse alignment from the ephemeris"
        : eclipseJustConcluded
          ? "Solar eclipse concluded · paused"
          : (playing ? "Playing · accelerated time" : "Paused");
    status.classList.toggle("eclipse", Boolean(state.eclipse));
  }

  function setSolarEclipseScreen(coverage) {
    if (coverage > 0) {
      const palette = solarPalette(coverage);
      solarEclipseTheme = palette;
      if (!solarEclipseActive) {
        solarEclipseActive = true;
        eclipseJustConcluded = false;
        document.body.classList.add("solar-eclipse-active");
        if (!playing) {
          playing = true;
          playbackMode = "solar-eclipse";
          previousFrame = 0;
          requestAnimationFrame(animate);
        }
      }
      const signature = Object.values(palette).join("|");
      if (signature !== solarPaletteSignature) {
        Object.entries(palette).forEach(([name, value]) => {
          document.body.style.setProperty(`--solar-${name}`, value);
        });
        solarPaletteSignature = signature;
      }
      if (playing) playbackMode = "solar-eclipse";
    } else if (solarEclipseActive) {
      solarEclipseActive = false;
      solarEclipseTheme = null;
      document.body.classList.remove("solar-eclipse-active");
      ["background", "surface", "inset", "text", "muted", "border", "input", "primary", "canvas"]
        .forEach((name) => document.body.style.removeProperty(`--solar-${name}`));
      solarPaletteSignature = "";
      if (playbackMode === "solar-eclipse") {
        playing = false;
        playbackMode = null;
        previousFrame = 0;
        eclipseJustConcluded = true;
      }
    }
  }

  function datePartsInZone(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    return Object.fromEntries(parts.map((part) => [part.type, part.value]));
  }

  function dateTimeToInput(date, timeZone) {
    const p = datePartsInZone(date, timeZone);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  }

  function localInputToUtc(value, timeZone) {
    const [day, clock] = value.split("T");
    const [year, month, date] = day.split("-").map(Number);
    const [hour, minute] = clock.split(":").map(Number);
    const target = Date.UTC(year, month - 1, date, hour, minute);
    let guess = target;
    for (let i = 0; i < 3; i += 1) {
      const p = datePartsInZone(new Date(guess), timeZone);
      const represented = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
      guess += target - represented;
    }
    return new Date(guess);
  }

  function updateDateLabels(state) {
    const zone = citySelect.value;
    const dateText = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, year: "numeric", month: "long", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
    }).format(simTime);
    const p = datePartsInZone(simTime, zone);
    const [localYear, localMonth, localDay] = [p.year, p.month, p.day].map(Number);
    const dayOfYear = Math.floor((Date.UTC(localYear, localMonth - 1, localDay) -
      Date.UTC(localYear, 0, 0)) / 86400000);
    const moonDay = Math.round(state.moonCycleDay);
    document.querySelector("#date-summary").textContent =
      `${CITY_NAMES[zone]}: ${dateText} · Day of Year: ${String(dayOfYear).padStart(3, "0")}`;
    document.querySelector("#moon-cycle").textContent = `Moon Cycle: ${moonDay}/27`;
    if (document.activeElement !== dateInput) dateInput.value = dateTimeToInput(simTime, zone);
  }

  function setTime(date) {
    simTime = new Date(date);
    shadowTrail = [];
    shadowTrailBucket = null;
    render();
  }

  function animate(now) {
    if (!playing) return;
    if (!previousFrame) previousFrame = now;
    const rawElapsed = Math.max(0, (now - previousFrame) / 1000);
    const elapsed = playbackMode === "solar-eclipse" ? rawElapsed : Math.min(rawElapsed, 0.2);
    previousFrame = now;
    const simMilliseconds = elapsed * (playbackMode === "solar-eclipse" ? 60000 : 60 * 3600000);
    simTime = new Date(simTime.getTime() + simMilliseconds);
    render();
    if (playing) requestAnimationFrame(animate);
  }

  function startPlayback() {
    if (playing) return;
    playing = true;
    playbackMode = solarEclipseActive ? "solar-eclipse" : "accelerated";
    eclipseJustConcluded = false;
    previousFrame = 0;
    render();
    requestAnimationFrame(animate);
  }

  function addPresets(containerId, presets, kind) {
    const container = document.querySelector(`#${containerId}`);
    presets.forEach(([labelText, isoDate]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "preset-button";
      button.textContent = labelText;
      button.setAttribute("aria-label", `Start simulation one week before ${kind} eclipse, ${labelText}`);
      button.addEventListener("click", () => {
        playing = false;
        playbackMode = null;
        const eclipseDate = new Date(`${isoDate}T00:00:00Z`);
        setTime(new Date(eclipseDate.getTime() - 7 * 86400000));
        startPlayback();
      });
      container.append(button);
    });
  }

  document.querySelector("#play-btn").addEventListener("click", startPlayback);
  document.querySelector("#pause-btn").addEventListener("click", () => {
    playing = false;
    playbackMode = null;
    previousFrame = 0;
    render();
  });
  document.querySelector("#reset-btn").addEventListener("click", () => {
    playing = false;
    playbackMode = null;
    eclipseJustConcluded = false;
    previousFrame = 0;
    setTime(EPOCH);
  });
  dateInput.addEventListener("change", () => {
    if (dateInput.value) {
      playing = false;
      playbackMode = null;
      previousFrame = 0;
      setTime(localInputToUtc(dateInput.value, citySelect.value));
    }
  });
  citySelect.addEventListener("change", render);
  window.addEventListener("resize", render);
  addPresets("solar-presets", solarEclipses, "solar");
  addPresets("lunar-presets", lunarEclipses, "lunar");
  render();
})();
