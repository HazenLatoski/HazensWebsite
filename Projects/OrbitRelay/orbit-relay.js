(() => {
  "use strict";

  const EARTH_RADIUS_KM = 6371;
  const MU_EARTH = 398600.4418;
  const EARTH_MU = MU_EARTH;
  const EARTH_ROTATION_S = 86164;
  const ATMOSPHERE_TOP_KM = 150;
  const ATMOSPHERE_SURFACE_DENSITY_KG_M3 = 0.004;
  const MAX_DRAG_ACCEL_MS2 = 300;
  const ATMOSPHERE_SPIN_GAIN = 0.004;
  const ATMOSPHERE_MAX_SPIN_RAD_S = 0.012;
  const ANTENNA_AXIS_OFFSET_RAD = Math.PI / 2;
  const POWER_WATTS = {
    idle: 12,
    receiving: 18,
    orienting: 55,
    transmitting: 60
  };
  const SATELLITE_COLLISION_RADIUS_KM = 160;
  const MAX_SATELLITES = 64;
  const GEO_ALTITUDE_KM = 35786;
  const RADIAL_LOG_REFERENCE_ALTITUDE_KM = 700;
  const EARTH_SCREEN_RADIUS_FRACTION = 0.5;
  const EARTH_GEO_SCREEN_RADIUS_FRACTION = 0.16;
  const EARTH_MIN_SCREEN_RADIUS_FRACTION = 0.08;
  const GEO_START_VIEW_MULTIPLIER = 10;
  const START_VIEW_ALTITUDE_KM = RADIAL_LOG_REFERENCE_ALTITUDE_KM * (
    Math.exp(
      ((1 - EARTH_SCREEN_RADIUS_FRACTION) *
        Math.log1p(GEO_ALTITUDE_KM / RADIAL_LOG_REFERENCE_ALTITUDE_KM)) /
      (GEO_START_VIEW_MULTIPLIER - EARTH_SCREEN_RADIUS_FRACTION)
    ) - 1
  );
  const SATELLITE_MIN_PERIGEE_KM = 165;
  const SATELLITE_NAMES = [
    "Aurora", "Beacon", "Cinder", "Draco", "Echo", "Falcon", "Gemini",
    "Helios", "Ion", "Juno", "Kepler", "Lumen", "Mica", "Nova", "Orion",
    "Pulsar", "Quasar", "Rhea", "Sirius", "Titan", "Umbra", "Vega"
  ];
  const G0 = 9.80665;
  const AU_KM = 149597870.7;
  const GAME_TIME_SCALE = 35;
  const ORBIT_TIME_SCALE = 105;
  const LAUNCH_MAX_TIMESTEP_MULTIPLIER = 1/16; // Cap warp during active launch burns (e.g., 0.5–2)
  const LAUNCH_COAST_MAX_TIMESTEP_MULTIPLIER = 4; // Allow faster warp once LV fuel is spent
  const MIN_TIMESTEP_EXPONENT = -4;
  const MAX_TIMESTEP_EXPONENT = 4;
  const FREQUENCY_GHZ = 2.2;
  const SYSTEM_LOSS_DB = 2.5;
  const UPLINK_RATE_MB_S = 0.012;
  const DOWNLINK_RATE_MB_S = 0.025;
  const DATA_PACKAGE_REWARD_USD = 5000;
  const SCORE_PER_PACKAGE = 1000;
  const SCORE_PER_MB_UPLINK = 5;
  const SCORE_PER_MB_DOWNLINK = 20;
  const SCORE_PER_ALTITUDE_KM = 1;
  const SCORE_ORBIT_INSERTION = 2500;
  const HIGH_SCORE_KEY = "orbit-relay-high-scores-v1";
  const HIGH_SCORE_LIMIT = 10;
  const DEFAULT_STATION_ANGLES = { tx: -Math.PI / 2, rx: Math.PI };

  const LAUNCH_VEHICLES = [
    {
      tier: "Suborbital Sounding Rocket",
      model: "Terrier-Improved Orion / Class",
      company: "NASA / Sounding Rocket Program",
      spec: "Suborbital ~100–110 km apogee; ~45–90 kg class",
      feel: "No sustained orbit—instant reentry test; teaches link-window timing & telemetry bursts",
      cost: 1500000,
      payloadKg: 90,
      thrustN: 20.75e6,
      dryMassKg: 560,
      propellantKg: 7000,
      isp: 235,
      dragAreaM2: 0.8,
      suborbital: true
    },
    {
      tier: "Air-Launched SmallSat",
      model: "Pegasus / Pegasus XL",
      company: "Northrop Grumman",
      spec: "LEO up to ~443 kg (XL/heritage class)",
      feel: "Air-drop head start reduces gravity losses, but tight fairing & legacy-era pricing",
      cost: 25000000,
      payloadKg: 443,
      thrustN: 1.5e6,
      dryMassKg: 3300,
      propellantKg: 36000,
      isp: 430,
      dragAreaM2: 1.5,
      airLaunchAltitudeKm: 12,
      airLaunchSpeedKmS: 0.24
    },
    {
      tier: "Dedicated Small Launcher",
      model: "Electron",
      company: "Rocket Lab",
      spec: "LEO up to ~300 kg (SSO ~200 kg)",
      feel: "Responsive, precision insertion for CubeSat/SmallSat buses with moderate margins",
      cost: 7500000,
      payloadKg: 300,
      thrustN: 9.0e5,
      dryMassKg: 1900,
      propellantKg: 24000,
      isp: 410,
      dragAreaM2: 1.3
    },
    {
      tier: "Light-Medium Solid Launcher",
      model: "Vega",
      company: "Avio / ESA heritage",
      spec: "~1,430–1,500 kg to 700 km polar/SSO",
      feel: "Higher initial altitude clears heavy drag quickly, less throttle/restart finesse",
      cost: 37000000,
      payloadKg: 1500,
      thrustN: 2.6e6,
      dryMassKg: 5000,
      propellantKg: 68000,
      isp: 440,
      dragAreaM2: 2.5
    },
    {
      tier: "Heavy Reusable Workhorse",
      model: "Falcon 9 Block 5",
      company: "SpaceX",
      spec: "LEO up to ~22,800 kg expendable (~17,500 kg recovered)",
      feel: "Massive bus/battery headroom and multi-payload rideshares; dominates late-game fleets",
      cost: 74000000,
      payloadKg: 22800,
      thrustN: 9.0e6,
      dryMassKg: 25000,
      propellantKg: 430000,
      isp: 465,
      dragAreaM2: 9
    }
  ];

  const BUS_TIERS = [
    {
      tier: "1U CubeSat",
      model: "1U Standard Platform",
      company: "GomSpace",
      payload: "0.3U payload volume",
      power: "Orbit-dependent (3.3 V / 5 V bus; sales-quoted)",
      cost: 85000,
      gameMassKg: 2,
      gamePowerScale: 1
    },
    {
      tier: "3U / 6U CubeSat",
      model: "XB6",
      company: "Blue Canyon Technologies",
      payload: "4U payload volume",
      power: "92–108 W solar array power",
      cost: 900000,
      gameMassKg: 8,
      gamePowerScale: 1.3
    },
    {
      tier: "MicroSat / ESPA",
      model: "S-CLASS",
      company: "York Space Systems",
      payload: "85+ kg payload mass",
      power: "500 W peak (extensible to 1 kW)",
      cost: 2500000,
      gameMassKg: 35,
      gamePowerScale: 1.7
    },
    {
      tier: "SmallSat / MiniSat",
      model: "Photon",
      company: "Rocket Lab",
      payload: "Up to 170–180 kg (config/orbit-dependent)",
      power: "High-Energy Photon: up to 600 W orbit-avg / 1.5 kW peak",
      cost: 8500000,
      gameMassKg: 90,
      gamePowerScale: 2.2
    },
    {
      tier: "Heavy / Deep-Space",
      model: "ESPAStar-D",
      company: "Northrop Grumman",
      payload: "≥1,920 kg total (≥320 kg/port across 6 ports)",
      power: "800 W orbit-avg (GEO) / 250 W orbit-avg (LEO); 1,200 W BOL total",
      cost: 47500000,
      gameMassKg: 250,
      gamePowerScale: 2.8
    }
  ];

  const ANTENNAS = [
    {
      type: "Hemispherical",
      model: "HEMI-180",
      company: "2NDSpace",
      bandGain: "UHF/VHF; ~3 dBi (180° hemisphere)",
      pointing: "180° hemisphere; broad coverage, easy pointing",
      cost: 15000,
      frequencyGHz: 0.4,
      gameGainDbi: 3,
      beamDeg: 180,
      dataRateScale: 0.25,
      powerDrawScale: 0.6,
      massKg: 2
    },
    {
      type: "Patch / Helical",
      model: "LYRA-S-PIN",
      company: "NewSpace Systems",
      bandGain: "S-band; ~6 dBi",
      pointing: "~80° beamwidth; moderate cone, body-pointing matters more",
      cost: 65000,
      frequencyGHz: 2.2,
      gameGainDbi: 6,
      beamDeg: 80,
      dataRateScale: 1,
      powerDrawScale: 1,
      massKg: 8
    },
    {
      type: "Horn / Wideband",
      model: "SemaLink Ku-Band Horn",
      company: "CTech",
      bandGain: "Ku-band; ~21–23 dBi",
      pointing: "Tighter cone; requires steady attitude lock",
      cost: 250000,
      frequencyGHz: 12,
      gameGainDbi: 22,
      beamDeg: 18,
      dataRateScale: 1.5,
      powerDrawScale: 1.35,
      massKg: 16
    },
    {
      type: "Deployable Reflector",
      model: "AstroMesh Deployable Reflector",
      company: "Northrop Grumman",
      bandGain: "UHF to Ka-band (up to 65 GHz); ~40+ dBi (aperture-dependent)",
      pointing: "Unfurls in orbit; razor-thin beam, precision attitude lock",
      cost: 1400000,
      frequencyGHz: 26,
      gameGainDbi: 40,
      beamDeg: 2.5,
      dataRateScale: 2.5,
      powerDrawScale: 2,
      massKg: 80
    },
    {
      type: "Active Phased Array",
      model: "Vireo Ka 288",
      company: "CesiumAstro",
      bandGain: "Ka-band AESA; 4 Tx channels, 800 Mbps",
      pointing: "Electronic beam steering, multi-channel TX, heavy power draw",
      cost: 3200000,
      frequencyGHz: 26,
      gameGainDbi: 30,
      beamDeg: 60,
      dataRateScale: 8,
      powerDrawScale: 4,
      electronicSteering: true,
      massKg: 40
    }
  ];

  const RX_STATIONS = [
    {
      tier: "Portable User Terminal",
      model: "Manpack / Flyaway VSAT",
      examples: "e.g. Hughes HL1100W / Intellian OW10HM",
      hardware: "Flat-panel ESA or 0.6–0.75 m dish; Ku/Ka-band",
      feel: "Broad coverage, easy auto-pointing, low gain & tiny bandwidth",
      cost: 15000,
      downlinkRateScale: 1,
      groundGainDbi: 31
    },
    {
      tier: "Fixed Consumer / Micro-Cell",
      model: "Small Fixed VSAT",
      examples: "e.g. 1.2 m–1.8 m dish",
      hardware: "Parabolic dish; Ku/Ka-band (~40–42 dBi)",
      feel: "Reliable rural internet / cellular backhaul node; tighter beam",
      cost: 65000,
      downlinkRateScale: 1.8,
      groundGainDbi: 41.5
    },
    {
      tier: "Regional Relay Node",
      model: "2.4 m Commercial Earth Station",
      examples: "2.4 m motorized tracking dish",
      hardware: "S/Ku/Ka-band",
      feel: "Strong link margin, good throughput for regional traffic",
      cost: 250000,
      downlinkRateScale: 3.2,
      groundGainDbi: 48
    },
    {
      tier: "High-Capacity Hub",
      model: "3.7 m–4.5 m Tracking Gateway",
      examples: "Dual-axis servo dish + radome",
      hardware: "C/Ku/Ka-band",
      feel: "High data rate, weather-protected, tracks fast LEO passes",
      cost: 850000,
      downlinkRateScale: 6,
      groundGainDbi: 51.5
    },
    {
      tier: "Teleport Gateway",
      model: "7.3 m+ Full-Scale Gateway",
      examples: "Large Cassegrain dish",
      hardware: "Multi-band + backup power",
      feel: "Massive EIRP & G/T; turns brief passes into huge payouts",
      cost: 2800000,
      downlinkRateScale: 11,
      groundGainDbi: 57.6
    }
  ];

  const FUEL_TANKS = [
    {
      tier: "Micro Diaphragm",
      model: "Rolling Metal Diaphragm Tank",
      company: "Moog",
      capacity: "0.9 L overwrapped oblate spheroid (MON-3 / hydrazine)",
      pressureMass: "121 bar MEOP; ultra-compact CubeSat/missile class",
      capacityL: 0.9,
      gameDryMassKg: 1,
      cost: 35000
    },
    {
      tier: "Spherical Monoprop",
      model: "PEPT-260",
      company: "RAFAEL",
      capacity: "7 L propellant / 9.3 L total Ti-6Al-4V sphere",
      pressureMass: "24 bar operating; 1.7 kg dry mass",
      capacityL: 7,
      gameDryMassKg: 1.7,
      cost: 140000
    },
    {
      tier: "Mid-Size Diaphragm",
      model: "DT 180",
      company: "Orbital Propulsion Centre",
      capacity: "180 L diaphragm tank (MON, MMH, hydrazine)",
      pressureMass: "35.6 bar MEOP; 21.0 kg dry mass",
      capacityL: 180,
      gameDryMassKg: 21,
      cost: 420000
    },
    {
      tier: "Heavy Surface-Tension",
      model: "Surface-Tension PMD Tank",
      company: "Northrop Grumman",
      capacity: "Multi-hundred-liter PMD tank (storable/GEO-class)",
      pressureMass: "High-heritage flight-qualified PMD; heavy mounting",
      capacityL: 300,
      gameDryMassKg: 85,
      cost: 1100000
    },
    {
      tier: "Flagship Bipropellant",
      model: "OST 26/X",
      company: "Orbital Propulsion Centre",
      capacity: "1,309–1,450 L cylindrical bipropellant (MON / MMH)",
      pressureMass: "19.5 bar operating; 57–61 kg dry mass",
      capacityL: 1309,
      gameDryMassKg: 59,
      cost: 2600000
    }
  ];

  const THRUSTERS = [
    {
      tier: "Micro Electric",
      model: "NPT30-I2",
      company: "ThrustMe",
      classThrust: "Gridded iodine ion; ~0.3–1.1 mN",
      ispPower: "High Isp (~2,400 s), ~35–65 W",
      massKg: 1.7,
      cost: 45000,
      gameThrustN: 55,
      ispS: 2400,
      powerDrawW: 65
    },
    {
      tier: "CubeSat Ion",
      model: "BIT-3",
      company: "Busek",
      classThrust: "RF ion (iodine/xenon); up to ~1.1–1.25 mN",
      ispPower: "~2,150–2,300 s, ~56–80 W",
      massKg: 1.4,
      cost: 185000,
      gameThrustN: 80,
      ispS: 2250,
      powerDrawW: 80
    },
    {
      tier: "Classic Monoprop",
      model: "MR-103",
      company: "Aerojet Rocketdyne / L3Harris",
      classThrust: "Hydrazine monoprop; ~0.19–1.13 N",
      ispPower: "~202–224 s, low electrical draw",
      massKg: 0.33,
      cost: 320000,
      gameThrustN: 160,
      ispS: 215,
      powerDrawW: 8
    },
    {
      tier: "Mid-Range Biprop / ACS",
      model: "MR-106 / MR-107 Class",
      company: "Aerojet Rocketdyne",
      classThrust: "Hydrazine ACS / Δv class (~9–222 N)",
      ispPower: "Moderate Isp, fast burns",
      massKg: 4.5,
      cost: 950000,
      gameThrustN: 380,
      ispS: 285,
      powerDrawW: 24
    },
    {
      tier: "Heavy Bus Propulsion",
      model: "MR-508 / Bipropellant Apogee Module",
      company: "Northrop Grumman",
      classThrust: "Heavy spacecraft / GEO-transfer class",
      ispPower: "High total impulse, steep mass/cost",
      massKg: 18,
      cost: 2800000,
      gameThrustN: 900,
      ispS: 315,
      powerDrawW: 40
    }
  ];

  const POWER_SOURCES = [
    {
      tier: "Body-Mounted CubeSat",
      model: "3U/6U Solar Panels",
      company: "EnduroSat / COTS class",
      output: "~8–50 W LEO class; fixed/simple faces",
      eclipseFeel: "Recharges only in sunlight; attitude-sensitive",
      massKg: 0.8,
      cost: 35000,
      gameOutputW: 18,
      eclipseImmune: false,
      needsSunPointing: true,
      sunPointingConeDeg: 32
    },
    {
      tier: "Deployable Origami Array",
      model: "PowerCube 1U",
      company: "Dcubed",
      output: "~100 W EOL deployable solar wing",
      eclipseFeel: "Higher output in sun; still drops to 0 W in eclipse",
      massKg: 1.2,
      cost: 120000,
      gameOutputW: 100,
      eclipseImmune: false,
      needsSunPointing: true,
      sunPointingConeDeg: 48
    },
    {
      tier: "Telescoping / Wing Array",
      model: "Compact Telescoping Array",
      company: "Northrop Grumman",
      output: "High-density stowed-to-deployed solar array",
      eclipseFeel: "Big power headroom for relays/electric burns; eclipse-dependent",
      massKg: 14,
      cost: 850000,
      gameOutputW: 300,
      eclipseImmune: false,
      needsSunPointing: true,
      sunPointingConeDeg: 60
    },
    {
      tier: "Radioisotope Generator",
      model: "MMRTG / SRG Class",
      company: "NASA / DOE heritage",
      output: "~55–110+ W continuous decay heat",
      eclipseFeel: "Eclipse-immune steady trickle; no pointing required",
      massKg: 45,
      cost: 4500000,
      gameOutputW: 110,
      eclipseImmune: true,
      needsSunPointing: false,
      sunPointingConeDeg: 0
    },
    {
      tier: "Fission Reactor Module",
      model: "Kilopower / KRUSTY Class",
      company: "NASA / LANL concept",
      output: "~1–10 kWe Stirling fission concept",
      eclipseFeel: "Eclipse-immune heavy output; huge mass/thermal penalty",
      massKg: 134,
      cost: 18000000,
      gameOutputW: 1500,
      eclipseImmune: true,
      needsSunPointing: false,
      sunPointingConeDeg: 0
    }
  ];

  const CDH_TIERS = [
    {
      tier: "Micro OBC",
      model: "NanoMind A3200",
      company: "GomSpace",
      cpu: "AVR32 MCU (AT32UC3C), 8–64 MHz, 1 core, IEEE 754 FPU (no FPGA)",
      storage: "~160 MB (128 MB flash + 32 MB RAM)",
      massKg: 0.15,
      cost: 22000,
      gameStorageMb: 160,
      gameSpeedMultiplier: 1
    },
    {
      tier: "Fault-Tolerant OBC",
      model: "Sirius OBC LEON3FT",
      company: "AAC Clyde Space",
      cpu: "LEON3FT (SPARCv8), 50 MHz, 1 core, IEEE 754 FPU + TMR FPGA logic",
      storage: "~2.06 GB (2 GB NAND + 64 MB RAM)",
      massKg: 0.4,
      cost: 95000,
      gameStorageMb: 2112,
      gameSpeedMultiplier: 1.4
    },
    {
      tier: "Hybrid SoC",
      model: "Q7 / Q7S",
      company: "Xiphos / AAC Clyde Space",
      cpu: "Dual-core ARM Cortex-A9 (up to 766 MHz) + Zynq-7020 FPGA (220 DSP slices)",
      storage: "Up to ~65 GB (2× 32 GB MicroSD + RAM)",
      massKg: 0.6,
      cost: 280000,
      gameStorageMb: 66560,
      gameSpeedMultiplier: 2.4
    },
    {
      tier: "High-Perf Payload OBC",
      model: "NanoMind HP MK3",
      company: "GomSpace",
      cpu: "Dual-core ARM Cortex-A9 (up to 800 MHz) + Zynq-7030/7045 FPGA (125K/350K logic cells)",
      storage: "~71–234 GB (eMMC + NOR + 1 GB RAM)",
      massKg: 0.9,
      cost: 740000,
      gameStorageMb: 131072,
      gameSpeedMultiplier: 3.5
    },
    {
      tier: "Rad-Hard SpaceVPX",
      model: "RAD5545 SpaceVPX",
      company: "BAE Systems",
      cpu: "RAD5545 SoC, up to 5.6 GOPS / 3.7 GFLOPS, multi-level cache",
      storage: "~5 GB+ (1 GB TMR + 4 GB flash + DDR3 DIMM)",
      massKg: 3.2,
      cost: 2400000,
      gameStorageMb: 5120,
      gameSpeedMultiplier: 6
    }
  ];

  const BATTERY_TIERS = [
    {
      tier: "Micro CubeSat Pack",
      model: "NanoPower BPX",
      company: "GomSpace",
      capacity: "Li-ion; ~100 Wh (28.8 V nominal, ~0.5 kg)",
      feel: "Tight eclipse budget; great for starter beacons, browns out under heavy burns",
      gameCapacity: 100,
      massKg: 0.5,
      cost: 18000
    },
    {
      tier: "Modular LEO Pack",
      model: "VES16 4S1P",
      company: "Saft",
      capacity: "Li-ion; ~67 Wh / 4.5 Ah class (0.7 kg)",
      feel: "Balanced starter/low-drag pack; forces duty-cycled TX bursts",
      gameCapacity: 67,
      massKg: 0.7,
      cost: 75000
    },
    {
      tier: "Multi-String Pack",
      model: "VES16 8S4P",
      company: "Saft",
      capacity: "Li-ion; up to ~520 Wh / 18 Ah (5.8 kg)",
      feel: "Comfortably rides out LEO eclipses plus attitude slews",
      gameCapacity: 520,
      massKg: 5.8,
      cost: 280000
    },
    {
      tier: "Heavy GEO / Bus Bank",
      model: "GEO Li-Ion Bus Battery Bank",
      company: "Northrop Grumman",
      capacity: "High-heritage Li-ion architecture (multi-kWh class)",
      feel: "Deep eclipse endurance & high-rate TX headroom; heavy mounting penalty",
      gameCapacity: 2500,
      massKg: 45,
      cost: 1200000
    },
    {
      tier: "Modular Flagship Array",
      model: "MA190 Modular Battery",
      company: "GS Yuasa",
      capacity: "Space Li-ion; scalable high-capacity cells",
      feel: "Near-uninterrupted high-power ops & multi-pass relays; steep mass/cost tax",
      gameCapacity: 6000,
      massKg: 95,
      cost: 2900000
    }
  ];

  const UPGRADE_INFO = {
    collision: {
      name: "Collision support",
      description: "Predicts future paths for other satellites. Level 1 adds short future trajectories for satellites above 1000 km; later levels extend the prediction to all orbits and full periods.",
      costs: [75000, 225000, 650000],
      max: 3
    }
  };

  const canvas = document.querySelector("#orbit-canvas");
  const ctx = canvas.getContext("2d");
  const statusEl = document.querySelector("#game-status");
  const separateButton = document.querySelector("#separate-btn");
  const resetStationsButton = document.querySelector("#reset-stations-btn");
  const heldKeys = new Set();
  const stars = Array.from({ length: 155 }, (_, i) => {
    const seed = i * 127.1 + 311.7;
    const frac = (x) => x - Math.floor(x);
    return {
      x: frac(Math.sin(seed) * 43758.5453),
      y: frac(Math.sin(seed * 1.73) * 96321.371),
      r: 0.5 + frac(Math.sin(seed * 0.53) * 12345.679) * 1.25,
      alpha: 0.22 + frac(Math.sin(seed * 2.31) * 24680.135) * 0.62
    };
  });

  const upgrades = { bus: 0, cdh: 0, antenna: 0, rxStation: 0, thruster: 0, power: 0, fuel: 0, battery: 0, launcher: 0, collision: 0 };
  const unlocked = {
    bus: new Set([0]),
    cdh: new Set([0]),
    antenna: new Set([0]),
    rxStation: new Set([0]),
    thruster: new Set([0]),
    power: new Set([0]),
    fuel: new Set([0]),
    battery: new Set([0]),
    launcher: new Set([0])
  };
  const CONFIG_TIERS = {
    bus: BUS_TIERS,
    cdh: CDH_TIERS,
    antenna: ANTENNAS,
    rxStation: RX_STATIONS,
    thruster: THRUSTERS,
    power: POWER_SOURCES,
    fuel: FUEL_TANKS,
    battery: BATTERY_TIERS,
    launcher: LAUNCH_VEHICLES
  };
  const career = { fundsUsd: 0, packages: 0, deliveredMb: 0 };
  const stationAngles = { ...DEFAULT_STATION_ANGLES };
  let stationDrag = null;
  let hoveredStationId = null;
  let viewGeometry = { cx: 0, cy: 0, earthRadiusPx: 0 };
  let highScores = loadHighScores();
  let game = createGame();
  let width = 1;
  let height = 1;
  let lastFrame = 0;
  let lastStatusKey = "";
  let lastUpgradeSignature = "";
  let timestepExponent = 0;

  const timestepMultiplier = () => 2 ** timestepExponent;

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const magnitude = (v) => Math.hypot(v[0], v[1]);
  const normalize = (v) => {
    const n = magnitude(v) || 1;
    return [v[0] / n, v[1] / n];
  };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const mul = (v, s) => [v[0] * s, v[1] * s];
  const radians = (deg) => deg * Math.PI / 180;
  const degrees = (rad) => rad * 180 / Math.PI;
  const formatUsd = (amount) => amount.toLocaleString("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0
  });
  const formatForceNewtons = (forceN) => {
    if (!Number.isFinite(forceN) || forceN < 0.5) return "0 N";
    if (forceN >= 1e6) return `${(forceN / 1e6).toFixed(2)} MN`;
    if (forceN >= 1e3) return `${(forceN / 1e3).toFixed(forceN >= 1e5 ? 0 : 1)} kN`;
    return `${forceN.toFixed(0)} N`;
  };
  const formatStorageCapacityMb = (mb) => {
    if (!Number.isFinite(mb)) return "0 MB";
    if (mb >= 1024) {
      const gb = mb / 1024;
      return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
    }
    return `${Math.round(mb)} MB`;
  };
  const formatDataAmountMb = (mb) => {
    const safe = Math.max(0, mb);
    return safe >= 1024 ? `${(safe / 1024).toFixed(2)} GB` : `${safe.toFixed(1)} MB`;
  };

  function componentStats() {
    const antenna = ANTENNAS[upgrades.antenna];
    const rxStation = RX_STATIONS[upgrades.rxStation];
    const thruster = THRUSTERS[upgrades.thruster];
    const powerSource = POWER_SOURCES[upgrades.power];
    const cdh = CDH_TIERS[upgrades.cdh];
    const fuelTank = FUEL_TANKS[upgrades.fuel];
    const battery = BATTERY_TIERS[upgrades.battery];
    const batteryCapacity = battery.gameCapacity;
    const busMass = BUS_TIERS[upgrades.bus].gameMassKg;
    const dryMass =
      busMass +
      cdh.massKg +
      antenna.massKg +
      18 +
      battery.massKg +
      22 +
      powerSource.massKg +
      thruster.massKg +
      fuelTank.gameDryMassKg;
    return {
      dryMass,
      fuelCapacityL: fuelTank.capacityL,
      fuelDensityKgL: 1,
      thrusterThrustN: thruster.gameThrustN,
      thrusterIspS: thruster.ispS,
      thrusterPowerDrawW: thruster.powerDrawW,
      batteryCapacity,
      txGainDbi: antenna.gameGainDbi,
      rxGainDbi: antenna.gameGainDbi,
      txBeamDeg: antenna.beamDeg,
      rxBeamDeg: antenna.beamDeg,
      txDataRateScale: antenna.dataRateScale,
      txPowerDrawScale: antenna.powerDrawScale,
      txElectronicSteering: Boolean(antenna.electronicSteering),
      txFrequencyGHz: antenna.frequencyGHz,
      txMassKg: antenna.massKg,
      rxDownlinkRateScale: rxStation.downlinkRateScale,
      rxGroundGainDbi: rxStation.groundGainDbi,
      powerOutputW: powerSource.gameOutputW * BUS_TIERS[upgrades.bus].gamePowerScale,
      powerEclipseImmune: powerSource.eclipseImmune,
      powerNeedsSunPointing: powerSource.needsSunPointing,
      powerSunPointingConeDeg: powerSource.sunPointingConeDeg,
      processingSpeedMultiplier: cdh.gameSpeedMultiplier,
      dataBufferMb: cdh.gameStorageMb
    };
  }

  function launchVehicle() {
    return LAUNCH_VEHICLES[upgrades.launcher];
  }

  function launchStartPosition(vehicle) {
    const altitudeKm = vehicle.airLaunchAltitudeKm || 0;
    // Launch from the TX range at the bottom of Earth where the local horizon is horizontal.
    return [0, (EARTH_RADIUS_KM + altitudeKm)];
  }

  function launchStartVelocity(vehicle) {
    const speed = vehicle.airLaunchSpeedKmS || 0;
    // Prograde at the bottom of Earth is toward positive x (counterclockwise orbit).
    return [speed, 0];
  }
  function launchRadialStretchFactor(radiusKm) {
    const altitudeKm = Math.max(0, radiusKm - EARTH_RADIUS_KM);
    const viewAltitudeKm = Math.max(
      START_VIEW_ALTITUDE_KM,
      altitudeKm + 100 + altitudeKm * 0.1
    );
    const earthZoomFraction = clamp(
      Math.log(viewAltitudeKm / START_VIEW_ALTITUDE_KM) /
        Math.log(GEO_ALTITUDE_KM / START_VIEW_ALTITUDE_KM),
      0,
      2
    );
    const earthScreenFraction = clamp(
      EARTH_SCREEN_RADIUS_FRACTION -
        (EARTH_SCREEN_RADIUS_FRACTION - EARTH_GEO_SCREEN_RADIUS_FRACTION) * earthZoomFraction,
      EARTH_MIN_SCREEN_RADIUS_FRACTION,
      EARTH_SCREEN_RADIUS_FRACTION
    );
    const radialLogSpan = Math.log1p(viewAltitudeKm / RADIAL_LOG_REFERENCE_ALTITUDE_KM);
    // Ratio of (d(screenRadius) / d(altitude)) to (screenRadius / radiusKm)
    const dScreenOverDr = (1 - earthScreenFraction) /
      (radialLogSpan * (RADIAL_LOG_REFERENCE_ALTITUDE_KM + altitudeKm));
    const screenFrac = earthScreenFraction +
      (1 - earthScreenFraction) * (Math.log1p(altitudeKm / RADIAL_LOG_REFERENCE_ALTITUDE_KM) / radialLogSpan);
    const sOverR = screenFrac / Math.max(radiusKm, EARTH_RADIUS_KM);
    return Math.max(0.05, dScreenOverDr / sOverR);
  }

  function freshScoreBreakdown() {
    return { packages: 0, uplink: 0, downlink: 0, altitude: 0, orbit: 0 };
  }

  function loadHighScores() {
    try {
      const raw = window.localStorage.getItem(HIGH_SCORE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((entry) => entry && Number.isFinite(entry.score)) : [];
    } catch {
      return [];
    }
  }

  function saveHighScores() {
    try {
      window.localStorage.setItem(HIGH_SCORE_KEY, JSON.stringify(highScores));
    } catch {
      // Storage can be unavailable in private or restricted file contexts.
    }
  }

  function approximateBeamwidthDeg(gainDbi) {
    if (gainDbi <= 0.5) return 360;
    if (gainDbi <= 3.5) return 180;
    // Approximate circular-aperture HPBW: theta ≈ sqrt(27000 / G_linear), with G_linear = 10^(dBi / 10).
    const linearGain = 10 ** (gainDbi / 10);
    return clamp(Math.sqrt(27000 / linearGain), 2, 360);
  }

  function craftMassKg() {
    const stats = componentStats();
    return stats.dryMass + game.craftFuel * stats.fuelDensityKgL;
  }

  function fullSpacecraftMassKg() {
    const stats = componentStats();
    return stats.dryMass + stats.fuelCapacityL * stats.fuelDensityKgL;
  }

  function createGame() {
    const stats = componentStats();
    const vehicle = launchVehicle();
    return {
      phase: "ready",
      launchIgnited: false,
      burnoutLogged: false,
      simSeconds: 0,
      position: launchStartPosition(vehicle),
      velocity: [0, 0],
      launchPitchDeg: 58,
      launchFuel: vehicle.propellantKg,
      craftFuel: stats.fuelCapacityL,
      battery: stats.batteryCapacity,
      score: 0,
      maxAltitudeKm: 0,
      scoreBreakdown: freshScoreBreakdown(),
      runId: "",
      flightRecorded: false,
      finalScore: 0,
      attitude: 0,
      spinRate: 0,
      atmosphereDepth: 0,
      dragKmS2: 0,
      adcsActive: false,
      powerDrawW: POWER_WATTS.idle,
      powerMode: "IDLE",
      satellites: [],
      satelliteSequence: 0,
      nextSatelliteLaunchAt: 60,
      explosion: null,
      collisionName: "",
      dataStored: 0,
      totalReceived: 0,
      totalDownlinked: 0,
      awardedPackages: 0,
      trail: [],
      tx: null,
      rx: null,
      sunDirection: [0.8, 0.6],
      sunlit: true,
      lastTxContact: false,
      lastRxContact: false,
      lastLog: ""
    };
  }

  function logEvent(message) {
    const log = document.querySelector("#mission-log");
    const item = document.createElement("li");
    const minute = Math.floor(game.simSeconds / 60);
    const second = Math.floor(game.simSeconds % 60).toString().padStart(2, "0");
    item.textContent = `${minute}:${second} — ${message}`;
    log.prepend(item);
    while (log.children.length > 6) log.lastElementChild.remove();
  }

  function startLaunch() {
    if (game.phase !== "ready") return;
    const vehicle = launchVehicle();
    if (craftMassKg() > vehicle.payloadKg) {
      setStatus(`The spacecraft is too heavy for the ${vehicle.model} (${vehicle.payloadKg.toLocaleString()} kg limit). Equip a heavier launcher or lighten the craft.`);
      return;
    }
    game.phase = "launch";
    finishStationDrag();
    hoveredStationId = null;
    canvas.style.cursor = "";
    game.launchIgnited = heldKeys.has("Space");
    game.burnoutLogged = false;
    game.launchFuel = vehicle.propellantKg;
    game.position = launchStartPosition(vehicle);
    game.velocity = launchStartVelocity(vehicle);
    game.maxAltitudeKm = Math.max(0, magnitude(game.position) - EARTH_RADIUS_KM);
    game.score = 0;
    game.scoreBreakdown = freshScoreBreakdown();
    game.finalScore = 0;
    game.flightRecorded = false;
    game.runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    igniteLaunchOnce(vehicle)
    hideFlightEndOverlay();
    game.trail = [];
    game.simSeconds = 0;
    game.dataStored = 0;
    game.totalReceived = 0;
    game.totalDownlinked = 0;
    game.awardedPackages = 0;
    game.battery = componentStats().batteryCapacity;
    game.craftFuel = componentStats().fuelCapacityL;
    game.lastTxContact = false;
    game.lastRxContact = false;
    game.attitude = 0;
    game.spinRate = 0;
    game.atmosphereDepth = 0;
    game.dragKmS2 = 0;
    game.adcsActive = false;
    game.powerDrawW = POWER_WATTS.idle;
    game.powerMode = "IDLE";
    game.satellites = [];
    game.satelliteSequence = 0;
    game.nextSatelliteLaunchAt = 60;
    game.explosion = null;
    game.collisionName = "";
    logEvent(`${vehicle.model} launch vehicle armed.`);
    if (vehicle.airLaunchAltitudeKm) {
      logEvent(`Air launch from ${vehicle.airLaunchAltitudeKm} km at ${vehicle.airLaunchSpeedKmS} km/s.`);
    }
    setStatus(game.launchIgnited
      ? "Launch thrust active. Steer toward the horizon to build orbital speed."
      : "Launch armed. Hold Space to ignite and thrust; steer toward the horizon.");
    refreshUI();
  }

  function separateVehicle() {
    if (game.phase !== "launch" || !game.launchIgnited) return;
    game.phase = "orbit";
    game.launchFuel = 0;
    game.attitude = Math.atan2(game.velocity[1], game.velocity[0]);
    game.spinRate = 0;
    game.adcsActive = false;
    const forecast = predictOrbitPath();
    if (forecast && forecast.bound && !forecast.collision) {
      game.score += SCORE_ORBIT_INSERTION;
      game.scoreBreakdown.orbit += SCORE_ORBIT_INSERTION;
      logEvent(`Spacecraft separated. Orbital insertion bonus +${SCORE_ORBIT_INSERTION.toLocaleString()}.`);
    } else {
      logEvent("Spacecraft separated on a suborbital trajectory.");
    }
    setStatus("Spacecraft separated. Arrows rotate the craft; thrust fires opposite the antenna. Hold Space to burn.");
    refreshUI();
  }

  function resetFlight() {
    heldKeys.clear();
    document.querySelector("#thrust-btn").classList.remove("is-held");
    game = createGame();
    lastStatusKey = "";
    hideFlightEndOverlay();
    document.querySelector("#mission-log").innerHTML = "<li>Flight reset. Vehicle ready on the pad.</li>";
    setStatus("Vehicle ready. Tune your launch angle and begin.");
    refreshUI();
  }

  function setStatus(message) {
    statusEl.textContent = message;
  }

  function earthRotationRadians() {
    const turns = game.simSeconds / EARTH_ROTATION_S;
    return (turns - Math.floor(turns)) * Math.PI * 2;
  }

  function stationDefinition(id, baseAngle, kind) {
    const angle = wrapAngle(baseAngle + earthRotationRadians());
    const normal = [Math.cos(angle), Math.sin(angle)];
    return {
      id,
      name: id.toUpperCase(),
      position: mul(normal, EARTH_RADIUS_KM),
      normal,
      kind
    };
  }

  function stationDefinitions() {
    return [
      stationDefinition("tx", stationAngles.tx, "uplink"),
      stationDefinition("rx", stationAngles.rx, "downlink")
    ];
  }

  function wrapAngle(angle) {
    while (angle > Math.PI) angle -= Math.PI * 2;
    while (angle < -Math.PI) angle += Math.PI * 2;
    return angle;
  }

  function isStationPlacementAllowed() {
    return game.phase === "ready";
  }

  function stationScreenPosition(station) {
    return [
      viewGeometry.cx + station.normal[0] * viewGeometry.earthRadiusPx,
      viewGeometry.cy - station.normal[1] * viewGeometry.earthRadiusPx
    ];
  }

  function stationAtCanvasPoint(point, hitRadius = 20) {
    if (!viewGeometry.earthRadiusPx) return null;
    let closest = null;
    let closestDistance = Infinity;
    for (const station of stationDefinitions()) {
      const [sx, sy] = stationScreenPosition(station);
      const distance = Math.hypot(point.x - sx, point.y - sy);
      if (distance <= hitRadius && distance < closestDistance) {
        closest = station;
        closestDistance = distance;
      }
    }
    return closest;
  }

  function canvasPointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function updateStationDrag(event) {
    if (!stationDrag || !viewGeometry.earthRadiusPx) return;
    const point = canvasPointFromEvent(event);
    stationAngles[stationDrag.id] = wrapAngle(
      Math.atan2(-(point.y - viewGeometry.cy), point.x - viewGeometry.cx)
    );
  }

  function finishStationDrag(event) {
    if (!stationDrag) return;
    const { pointerId } = stationDrag;
    stationDrag = null;
    if (canvas.hasPointerCapture && canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
    hoveredStationId = null;
    canvas.style.cursor = isStationPlacementAllowed() ? "" : "default";
  }

  function resetStationPlacement() {
    if (!isStationPlacementAllowed()) return;
    finishStationDrag();
    stationAngles.tx = DEFAULT_STATION_ANGLES.tx;
    stationAngles.rx = DEFAULT_STATION_ANGLES.rx;
    hoveredStationId = null;
    canvas.style.cursor = "";
    logEvent("TX and RX stations reset to their default locations.");
  }

  function antennaAxisAngle() {
    return wrapAngle(game.attitude + ANTENNA_AXIS_OFFSET_RAD);
  }

  function thrustAxisAngle() {
    // Thrust is hard-mounted opposite the antenna axis; rotating the craft slews both together.
    return wrapAngle(antennaAxisAngle() + Math.PI);
  }

  function thrustDirection() {
    return [Math.cos(thrustAxisAngle()), Math.sin(thrustAxisAngle())];
  }

  function linkForStation(station) {
    if (game.phase !== "orbit") {
      return { visible: false, margin: -Infinity, rangeKm: 0, pointingError: 180, pointed: false };
    }
    const line = sub(game.position, station.position);
    const rangeKm = magnitude(line);
    const visible = dot(station.normal, line) > 0 && rangeKm > 0;
    const toStation = mul(line, -1);
    const targetAngle = Math.atan2(toStation[1], toStation[0]);
    const pointingError = Math.abs(degrees(wrapAngle(targetAngle - antennaAxisAngle())));
    const comps = componentStats();
    const beam = station.id === "tx" ? comps.rxBeamDeg : comps.txBeamDeg;
    const spacecraftGain = station.id === "tx" ? comps.rxGainDbi : comps.txGainDbi;
    const electronicSteering = station.id === "rx" && comps.txElectronicSteering;
    const pointingSensitive = !electronicSteering && beam < 360;
    const pointingLoss = electronicSteering || beam >= 360
      ? 0
      : Math.min(42, 12 * (pointingError / beam) ** 2);
    const frequencyGHz = station.id === "rx" ? comps.txFrequencyGHz : FREQUENCY_GHZ;
    const fspl = 92.45 + 20 * Math.log10(frequencyGHz) + 20 * Math.log10(Math.max(rangeKm, 1));
    const txPower = station.id === "tx" ? 40 : 32;
    const groundGain = station.id === "tx" ? 28 : comps.rxGroundGainDbi;
    const sensitivity = station.id === "tx" ? -110 : -112;
    const margin = txPower + groundGain + spacecraftGain - pointingLoss - fspl - SYSTEM_LOSS_DB - sensitivity;
    return {
      visible,
      margin,
      rangeKm,
      pointingError,
      pointingSensitive,
      electronicSteering,
      pointed: electronicSteering || beam >= 360 || pointingError < Math.max(10, beam * 0.45),
      receivedPower: txPower + groundGain + spacecraftGain - pointingLoss - fspl - SYSTEM_LOSS_DB
    };
  }

  function currentSunDirection() {
    const annualAngle = 0.72 + (game.simSeconds / (365.25636 * 86400)) * Math.PI * 2;
    return [Math.cos(annualAngle), Math.sin(annualAngle)];
  }

  function inEarthShadow(sunDirection) {
    const alongSun = dot(game.position, sunDirection);
    if (alongSun >= 0) return false;
    const crossTrack = magnitude(sub(game.position, mul(sunDirection, alongSun)));
    return crossTrack < EARTH_RADIUS_KM;
  }

  function updateAttitude(realDt) {
    game.adcsActive = false;
    if (game.phase === "ready" || game.phase === "launch") {
      let steering = 0;
      if (heldKeys.has("ArrowUp") || heldKeys.has("ArrowRight")) steering += 1;
      if (heldKeys.has("ArrowDown") || heldKeys.has("ArrowLeft")) steering -= 1;
      game.launchPitchDeg = clamp(game.launchPitchDeg + steering * 38 * realDt, 0, 88);
      return;
    }
    if (game.phase !== "orbit") return;
    let turn = 0;
    if (heldKeys.has("ArrowUp") || heldKeys.has("ArrowLeft")) turn += 1;
    if (heldKeys.has("ArrowDown") || heldKeys.has("ArrowRight")) turn -= 1;
    if (!turn || game.battery <= 0.05) return;
    game.attitude = wrapAngle(game.attitude + turn * radians(115) * realDt);
    game.adcsActive = true;
  }

  function spacecraftDryMass() {
    return componentStats().dryMass;
  }

  function totalVehicleMassKg() {
    const stats = componentStats();
    const propellantMassKg = game.craftFuel * stats.fuelDensityKgL;
    if (game.phase === "launch") {
      return launchVehicle().dryMassKg + game.launchFuel + stats.dryMass + propellantMassKg;
    }
    return stats.dryMass + propellantMassKg;
  }

function rocketThrustDirection() {
    const radius = Math.max(magnitude(game.position), EARTH_RADIUS_KM);
    const radial = normalize(game.position);
    const prograde = [-radial[1], radial[0]];
    // Treat launchPitchDeg as the desired direction in screen space,
    // then un-warp the radial component so the rocket travels along the arrow.
    const pitch = radians(game.launchPitchDeg);
    const stretch = launchRadialStretchFactor(radius);
    const physTangential = Math.cos(pitch);
    const physRadial = Math.sin(pitch) / stretch;
    return normalize(add(mul(prograde, physTangential), mul(radial, physRadial)));
  }

  function calculateLinks() {
    const [txStation, rxStation] = stationDefinitions();
    return { tx: linkForStation(txStation), rx: linkForStation(rxStation) };
  }

  function solveKepler(meanAnomaly, eccentricity) {
    let E = meanAnomaly;
    for (let i = 0; i < 8; i += 1) {
      const delta = (E - eccentricity * Math.sin(E) - meanAnomaly) / (1 - eccentricity * Math.cos(E));
      E -= delta;
      if (Math.abs(delta) < 1e-7) break;
    }
    return E;
  }

  function satellitePositionAt(sat, simSeconds) {
    const meanAnomaly = sat.meanAnomaly0 + sat.meanMotion * (simSeconds - sat.launchTime);
    const E = solveKepler(meanAnomaly, sat.eccentricity);
    const xp = sat.semiMajorKm * (Math.cos(E) - sat.eccentricity);
    const yp = sat.semiMajorKm * Math.sqrt(1 - sat.eccentricity ** 2) * Math.sin(E) * sat.direction;
    const cosW = Math.cos(sat.argumentPerigee);
    const sinW = Math.sin(sat.argumentPerigee);
    return [xp * cosW - yp * sinW, xp * sinW + yp * cosW];
  }

  function satelliteLaunchInterval(simSeconds) {
    return 45 + 700 * Math.exp(-Math.max(0, simSeconds) / 4000);
  }

  function randomSatelliteOrbit() {
    const roll = Math.random();
    let perigeeAlt;
    let apogeeAlt;
    if (roll < 0.34) {
      // LEO: near-circular through mildly eccentric.
      perigeeAlt = 220 + Math.random() ** 1.4 * 1100;
      apogeeAlt = perigeeAlt + Math.random() ** 1.8 * (300 + perigeeAlt * 0.9);
    } else if (roll < 0.5) {
      // Elliptical LEO/MEO that cuts across several altitude shells.
      perigeeAlt = 180 + Math.random() * 900;
      apogeeAlt = perigeeAlt + 900 + Math.random() ** 1.3 * 9000;
    } else if (roll < 0.68) {
      // MEO: medium altitudes, circular through noticeably eccentric.
      perigeeAlt = 2500 + Math.random() * 18000;
      apogeeAlt = perigeeAlt + Math.random() ** 1.5 * (GEO_ALTITUDE_KM - perigeeAlt);
    } else if (roll < 0.84) {
      // GTO / high-eccentricity orbits with apogee up to GEO.
      perigeeAlt = SATELLITE_MIN_PERIGEE_KM + Math.random() * 700;
      apogeeAlt = 14000 + Math.random() * (GEO_ALTITUDE_KM - 14000);
    } else {
      // GEO belt and near-geostationary orbits.
      perigeeAlt = 30000 + Math.random() * (GEO_ALTITUDE_KM - 30000);
      apogeeAlt = perigeeAlt + Math.random() ** 2 * (GEO_ALTITUDE_KM - perigeeAlt);
    }
    perigeeAlt = Math.max(SATELLITE_MIN_PERIGEE_KM, perigeeAlt);
    apogeeAlt = Math.min(GEO_ALTITUDE_KM, Math.max(perigeeAlt, apogeeAlt));
    perigeeAlt = Math.min(perigeeAlt, apogeeAlt);
    return { perigeeAlt, apogeeAlt };
  }

  function spawnOtherSatellite() {
    const { perigeeAlt, apogeeAlt } = randomSatelliteOrbit();
    const perigeeRadius = EARTH_RADIUS_KM + perigeeAlt;
    const apogeeRadius = EARTH_RADIUS_KM + apogeeAlt;
    const semiMajorKm = (perigeeRadius + apogeeRadius) / 2;
    const eccentricity = (apogeeRadius - perigeeRadius) / (apogeeRadius + perigeeRadius);
    const nameIndex = game.satelliteSequence % SATELLITE_NAMES.length;
    const generation = Math.floor(game.satelliteSequence / SATELLITE_NAMES.length) + 1;
    game.satelliteSequence += 1;
    const sat = {
      name: `${SATELLITE_NAMES[nameIndex]}-${generation}`,
      semiMajorKm,
      eccentricity,
      argumentPerigee: Math.random() * Math.PI * 2,
      meanAnomaly0: Math.random() * Math.PI * 2,
      meanMotion: Math.sqrt(MU_EARTH / semiMajorKm ** 3),
      direction: Math.random() < 0.22 ? -1 : 1,
      launchTime: game.simSeconds,
      perigeeAltKm: perigeeAlt,
      apogeeAltKm: apogeeAlt,
      position: [0, 0]
    };
    sat.position = satellitePositionAt(sat, game.simSeconds);
    if (game.phase === "orbit" && magnitude(sub(sat.position, game.position)) < SATELLITE_COLLISION_RADIUS_KM * 3) {
      // Avoid spawning a third-party satellite directly on top of the player's spacecraft.
      sat.meanAnomaly0 = wrapAngle(sat.meanAnomaly0 + Math.PI);
      sat.position = satellitePositionAt(sat, game.simSeconds);
    }
    if (game.satellites.length >= MAX_SATELLITES) game.satellites.shift();
    game.satellites.push(sat);
  }

  function updateSatelliteLaunches() {
    if (game.phase !== "launch" && game.phase !== "orbit") return;
    let spawned = 0;
    while (game.simSeconds >= game.nextSatelliteLaunchAt && spawned < 3) {
      spawnOtherSatellite();
      spawned += 1;
      game.nextSatelliteLaunchAt += satelliteLaunchInterval(game.simSeconds);
      if (game.nextSatelliteLaunchAt <= game.simSeconds) {
        game.nextSatelliteLaunchAt = game.simSeconds + satelliteLaunchInterval(game.simSeconds);
      }
    }
    if (game.nextSatelliteLaunchAt <= game.simSeconds) {
      game.nextSatelliteLaunchAt = game.simSeconds + satelliteLaunchInterval(game.simSeconds);
    }
  }

  function createExplosion(position) {
    const colors = ["#fff0b8", "#ffc15e", "#ff7a3d", "#ffd88a"];
    const particles = Array.from({ length: 34 }, (_, i) => ({
      angle: (i / 34) * Math.PI * 2 + (Math.random() - 0.5) * 0.5,
      speed: 20 + Math.random() * 95,
      size: 1 + Math.random() * 2.6,
      life: 0.55 + Math.random() * 0.95,
      color: colors[i % colors.length]
    }));
    return { position: [...position], startTime: performance.now(), particles };
  }

  function triggerSatelliteCollision(sat) {
    const collisionPosition = mul(add(game.position, sat.position), 0.5);
    game.phase = "destroyed";
    game.collisionName = sat.name;
    game.satellites = game.satellites.filter((other) => other !== sat);
    game.explosion = createExplosion(collisionPosition);
    logEvent(`Collision with ${sat.name}. Spacecraft destroyed.`);
  }

  function updateOtherSatellites() {
    for (const sat of game.satellites) {
      sat.position = satellitePositionAt(sat, game.simSeconds);
    }
    if (game.phase !== "orbit") return false;
    const radiusSq = SATELLITE_COLLISION_RADIUS_KM ** 2;
    for (const sat of game.satellites) {
      const dx = game.position[0] - sat.position[0];
      const dy = game.position[1] - sat.position[1];
      if (dx * dx + dy * dy <= radiusSq) {
        triggerSatelliteCollision(sat);
        return true;
      }
    }
    return false;
  }

  function integrateSubstep(dt) {
    if (game.phase !== "launch" && game.phase !== "orbit") return;
    game.simSeconds += dt;
    updateSatelliteLaunches();
    const radius = Math.max(magnitude(game.position), EARTH_RADIUS_KM);
    const radial = normalize(game.position);
    let acceleration = mul(game.position, -MU_EARTH / (radius ** 3));
    const craftMass = totalVehicleMassKg();
    const components = componentStats();
    let orbitThrusterFiring = false;

    if (game.phase === "launch" && game.launchFuel > 0 && heldKeys.has("Space")) {
      const vehicle = launchVehicle();
      const flowKgS = vehicle.thrustN / (vehicle.isp * G0);
      const burnKg = Math.min(game.launchFuel, flowKgS * dt);
      const thrustAccel = vehicle.thrustN / (Math.max(1, craftMass) * 1000);
      acceleration = add(acceleration, mul(rocketThrustDirection(), thrustAccel));
      game.launchFuel -= burnKg;
      const altitude = radius - EARTH_RADIUS_KM;
      if (altitude > 18 && !heldKeys.size) {
        game.launchPitchDeg = Math.max(0, game.launchPitchDeg - 0.52 * dt);
      }
    }

    if (game.phase === "orbit") {
      const direction = thrustDirection();
      if (heldKeys.has("Space") && game.craftFuel > 0 && game.battery > 0.05) {
        orbitThrusterFiring = true;
        const thrustAcceleration = components.thrusterThrustN / (Math.max(1, craftMass) * 1000);
        acceleration = add(acceleration, mul(direction, thrustAcceleration));
        const flowKgS = components.thrusterThrustN / (components.thrusterIspS * G0);
        const burnL = (flowKgS * dt) / Math.max(0.001, components.fuelDensityKgL);
        game.craftFuel = Math.max(0, game.craftFuel - burnL);
      }
    }

    const altitude = radius - EARTH_RADIUS_KM;
    const atmosphereDepth = clamp(1 - Math.max(0, altitude) / ATMOSPHERE_TOP_KM, 0, 1);
    game.atmosphereDepth = atmosphereDepth;
    game.dragKmS2 = 0;
    const speed = magnitude(game.velocity);
    if (altitude < ATMOSPHERE_TOP_KM && speed > 0) {
      // Atmospheric density rises linearly from zero at the top of the layer to max at the surface.
      const density = ATMOSPHERE_SURFACE_DENSITY_KG_M3 * atmosphereDepth;
      const speedMs = speed * 1000;
      const area = game.phase === "launch" ? (launchVehicle().dragAreaM2 || 9) : 2;
      const dragMs2 = Math.min(MAX_DRAG_ACCEL_MS2, 0.5 * density * speedMs ** 2 * 1.2 * area / Math.max(craftMass, 1));
      const dragKmS2 = dragMs2 / 1000;
      game.dragKmS2 = dragKmS2;
      acceleration = sub(acceleration, mul(normalize(game.velocity), dragKmS2));
      if (game.phase === "orbit") {
        const angularMomentumSign = Math.sign(game.position[0] * game.velocity[1] - game.position[1] * game.velocity[0]) || 1;
        game.spinRate = clamp(
          game.spinRate + angularMomentumSign * (dragKmS2) * ATMOSPHERE_SPIN_GAIN * dt,
          -ATMOSPHERE_MAX_SPIN_RAD_S,
          ATMOSPHERE_MAX_SPIN_RAD_S
        );
      }
    }

    game.velocity = add(game.velocity, mul(acceleration, dt));
    game.position = add(game.position, mul(game.velocity, dt));
    if (game.phase === "orbit" && game.spinRate) {
      game.attitude = wrapAngle(game.attitude + game.spinRate * dt);
    }
    const currentRadius = magnitude(game.position);
    if (game.phase === "launch" || game.phase === "orbit") {
      const liveAltitudeKm = Math.max(0, currentRadius - EARTH_RADIUS_KM);
      if (liveAltitudeKm > game.maxAltitudeKm) {
        const altitudeGain = (liveAltitudeKm - game.maxAltitudeKm) * SCORE_PER_ALTITUDE_KM;
        game.score += altitudeGain;
        game.scoreBreakdown.altitude += altitudeGain;
        game.maxAltitudeKm = liveAltitudeKm;
      }
    }
    if (currentRadius < EARTH_RADIUS_KM) {
      game.position = mul(normalize(game.position), EARTH_RADIUS_KM);
      if (game.phase === "orbit" || dot(game.velocity, radial) < 0) {
        game.phase = "crashed";
        logEvent("Spacecraft impacted Earth. Reset the flight to try again.");
      }
    }
    if (game.phase === "launch" || game.phase === "orbit") {
      const collided = updateOtherSatellites();
      if (collided) return;
    }

    game.sunDirection = currentSunDirection();
    game.sunlit = !inEarthShadow(game.sunDirection);

    if (game.phase === "orbit") {
      const links = calculateLinks();
      game.tx = links.tx;
      game.rx = links.rx;
      const panelNormal = [Math.cos(antennaAxisAngle()), Math.sin(antennaAxisAngle())];
      const sunFacing = !components.powerNeedsSunPointing ||
        dot(panelNormal, game.sunDirection) > Math.cos(radians(components.powerSunPointingConeDeg));
      const powerAvailable = components.powerEclipseImmune || game.sunlit;
      if (powerAvailable && sunFacing) {
        game.battery = Math.min(
          componentStats().batteryCapacity,
          game.battery + (components.powerOutputW / 3600) * dt
        );
      }

      const txGood = game.battery > 0.05 && links.tx.visible && links.tx.margin >= 0;
      const rxGood = game.battery > 0.05 && links.rx.visible && links.rx.margin >= 0 && game.dataStored > 0;
      const receivingData = txGood && game.dataStored < components.dataBufferMb - 1e-9;
      const transmittingData = rxGood;

      game.powerDrawW = POWER_WATTS.idle;
      game.powerMode = "IDLE";
      if (receivingData) {
        game.powerDrawW = POWER_WATTS.receiving;
        game.powerMode = "RX";
      }
      if (game.adcsActive && POWER_WATTS.orienting > game.powerDrawW) {
        game.powerDrawW = POWER_WATTS.orienting;
        game.powerMode = "ADCS";
      }
      if (transmittingData) {
        game.powerDrawW = POWER_WATTS.transmitting;
        game.powerMode = "TX";
      }
      if (orbitThrusterFiring) {
        game.powerDrawW += components.thrusterPowerDrawW;
        game.powerMode = game.powerMode === "IDLE" ? "THRUST" : `${game.powerMode}+THRUST`;
      }

      if (txGood) {
        const received = Math.min(
          components.dataBufferMb - game.dataStored,
          UPLINK_RATE_MB_S * components.processingSpeedMultiplier * dt
        );
        game.dataStored += received;
        game.totalReceived += received;
        game.score += received * SCORE_PER_MB_UPLINK;
        game.scoreBreakdown.uplink += received * SCORE_PER_MB_UPLINK;
      }
      if (rxGood) {
        const sent = Math.min(
          game.dataStored,
          DOWNLINK_RATE_MB_S * components.txDataRateScale * components.rxDownlinkRateScale * components.processingSpeedMultiplier * dt
        );
        game.dataStored -= sent;
        game.totalDownlinked += sent;
        career.deliveredMb += sent;
        game.score += sent * SCORE_PER_MB_DOWNLINK;
        game.scoreBreakdown.downlink += sent * SCORE_PER_MB_DOWNLINK;
        const packages = Math.floor(game.totalDownlinked / 5);
        if (packages > game.awardedPackages) {
          const newPackages = packages - game.awardedPackages;
          const earned = newPackages * DATA_PACKAGE_REWARD_USD;
          career.fundsUsd += earned;
          career.packages += newPackages;
          game.awardedPackages = packages;
          game.score += newPackages * SCORE_PER_PACKAGE;
          game.scoreBreakdown.packages += newPackages * SCORE_PER_PACKAGE;
          logEvent(`Science package delivered. +${formatUsd(earned)}.`);
        }
      }

      if (txGood && !game.lastTxContact) logEvent("TX link closed. Collecting science data.");
      if (rxGood && !game.lastRxContact) logEvent("RX link closed. Downlinking stored data.");
      if (!txGood && game.lastTxContact) logEvent("TX contact lost.");
      if (!rxGood && game.lastRxContact) logEvent("RX contact lost.");
      game.lastTxContact = txGood;
      game.lastRxContact = rxGood;
    } else if (game.phase === "launch") {
      game.powerDrawW = POWER_WATTS.idle;
      game.powerMode = "IDLE";
    }

    // Convert watt draw to watt-hours per simulated second (1 Wh = 3600 W·s).
    game.battery = Math.max(0, game.battery - (game.powerDrawW / 3600) * dt);

    if (game.phase === "launch" && game.launchFuel <= 0 && !game.burnoutLogged) {
      game.burnoutLogged = true;
      const vehicle = launchVehicle();
      logEvent(vehicle.suborbital
        ? "Sounding rocket burnout. Coast toward apogee, then separate the payload for a brief telemetry window."
        : "Launch vehicle burnout. Separate the spacecraft to begin orbital operations.");
    }
  }

function computeFlightRevenueStep(gameState, stats, dtSeconds, activeRxStation) {
  const altitudeKm = Number.isFinite(gameState.altitudeKm) ? gameState.altitudeKm : 0;
  const scale = Number.isFinite(stats?.cdhCompressionScale) ? stats.cdhCompressionScale : 1;
  const inScienceBand = altitudeKm >= 60;
  const flightRateUsdPerSec = inScienceBand
    ? (altitudeKm >= 100 ? 420 : 160) * scale
    : 35;
  const flightDurationRevenue = flightRateUsdPerSec * dtSeconds;

  const rxScale = activeRxStation
    ? (activeRxStation.revenueScale ?? activeRxStation.downlinkRateScale ?? 1)
    : 1;
  const downlinkedMb = Number.isFinite(gameState.lastDownlinkedMb) ? gameState.lastDownlinkedMb : 0;
  const relayRevenue = downlinkedMb * 1800 * rxScale;

  gameState.lastDownlinkedMb = 0;

  return {
    flightDurationRevenue,
    relayRevenue,
    total: flightDurationRevenue + relayRevenue
  };
}

function onLaunchIgnition(gameState, lvTier, payloadKg) {
  const base = lvTier.baseManifestUsd ?? 15000;
  const perKg = lvTier.perKgUsd ?? 250;
  const manifestPayout = base + payloadKg * perKg;
  career.fundsUsd += manifestPayout;
  gameState.flightManifestPayout = manifestPayout;
}

function igniteLaunchOnce(vehicle) {
  if (!game.runId || game.manifestPaidRunId === game.runId) return;
  game.manifestPaidRunId = game.runId;
  onLaunchIgnition(game, vehicle, craftMassKg());
}
  

  function stepFrame(now) {
    if (!lastFrame) lastFrame = now;
    const realDt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    updateAttitude(realDt);

let lastStepDt = 0;
    if ((game.phase === "launch" && game.launchIgnited) || game.phase === "orbit") {
      let effectiveMultiplier = timestepMultiplier();
      if (game.phase === "launch") {
        const cap = game.launchFuel > 0
          ? LAUNCH_MAX_TIMESTEP_MULTIPLIER
          : LAUNCH_COAST_MAX_TIMESTEP_MULTIPLIER;
        effectiveMultiplier = Math.min(effectiveMultiplier, cap);
      }
      const simDt = realDt * (game.phase === "orbit" ? ORBIT_TIME_SCALE : GAME_TIME_SCALE) * effectiveMultiplier;
      const steps = Math.max(1, Math.ceil(simDt / 0.8));
      const step = simDt / steps;
      lastStepDt = simDt;
      for (let i = 0; i < steps; i += 1) integrateSubstep(step);
      game.trail.push([...game.position]);
      if (game.trail.length > 700) game.trail.shift();
    }

    if (((game.phase === "launch" && game.launchIgnited) || game.phase === "orbit") && game.phase !== "ended" && lastStepDt > 0) {
      const stats = componentStats();
      const activeRxStation = RX_STATIONS[upgrades.rxStation] || null;
      const altitudeKm = Math.max(0, magnitude(game.position) - EARTH_RADIUS_KM);
      const payout = computeFlightRevenueStep(
        { ...game, altitudeKm },
        { ...stats, cdhCompressionScale: stats.processingSpeedMultiplier },
        lastStepDt,
        activeRxStation
      );
      career.fundsUsd += payout.total;
      game.flightDurationEarned = (game.flightDurationEarned || 0) + payout.flightDurationRevenue;
      game.flightRelayEarned = (game.flightRelayEarned || 0) + payout.relayRevenue;
    }

    updateStatus();
    recordFlightEndIfNeeded();
    refreshUI();
    drawGame();
    requestAnimationFrame(stepFrame);
  }

  function updateStatus() {
    if (game.phase === "ready") {
      const vehicle = launchVehicle();
      const overPayload = fullSpacecraftMassKg() > vehicle.payloadKg;
      setStatus(overPayload
        ? `Payload exceeds the ${vehicle.model}'s ${vehicle.payloadKg.toLocaleString()} kg limit. Equip a heavier launcher or lighten the spacecraft.`
        : `${vehicle.model} ready. Use arrows to tune launch pitch, then hold Space to launch.`);
      return;
    }
    if (game.phase === "launch") {
      if (game.launchFuel > 0) {
        setStatus(!game.launchIgnited
          ? "Launch armed. Hold Space (or the thrust button) to ignite and thrust."
          : heldKeys.has("Space")
            ? "Launch thrust active. Steer toward the horizon to build orbital speed."
            : "Engine off. Hold Space to resume the launch burn.");
      } else if (launchVehicle().suborbital) {
        setStatus("Sounding rocket burnout. Coast toward apogee, then separate the payload for a brief telemetry window before reentry.");
      } else {
        setStatus("Launch vehicle burnout. Separate the spacecraft to take control.");
      }
      return;
    }
    if (game.phase === "crashed") {
      setStatus("Mission ended on Earth's surface. Reset the flight to try another launch.");
      return;
    }
    if (game.phase === "destroyed") {
      setStatus(`COLLISION: spacecraft destroyed after hitting ${game.collisionName || "another satellite"}. Reset the flight to try again.`);
      return;
    }

    const tx = game.tx || linkForStation(stationDefinitions()[0]);
    const rx = game.rx || linkForStation(stationDefinitions()[1]);
    if (tx.visible && tx.margin >= 0 && game.battery > 0.05 && game.dataStored < componentStats().dataBufferMb) {
      setStatus("TX uplink is closed. Receiving science data.");
    } else if (rx.visible && rx.margin >= 0 && game.battery > 0.05 && game.dataStored > 0) {
      setStatus("RX downlink is closed. Sending stored data.");
    } else if (tx.visible && tx.margin < 0) {
      setStatus(`TX station in view, but link margin is ${tx.margin.toFixed(1)} dB. Improve pointing or antenna gain.`);
    } else if (rx.visible && rx.margin < 0) {
      setStatus(`RX station in view, but link margin is ${rx.margin.toFixed(1)} dB. Improve pointing or antenna gain.`);
    } else if (game.battery <= 0.05) {
      setStatus("Battery depleted. Attitude control and thrusters are offline until the panels recharge in sunlight.");
    } else if (heldKeys.has("Space")) {
      setStatus("Thrusters firing opposite the antenna. Release Space to coast.");
    } else {
      setStatus("Arrows rotate the spacecraft. Thrust fires opposite the antenna; hold Space to burn.");
    }
  }

  function setStatus(message) {
    statusEl.textContent = message;
  }

  function drawGame() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#060c19";
    ctx.fillRect(0, 0, width, height);
    drawStars();

    const hudWidth = Math.min(width * 0.38, width < 520 ? 124 : 230);
    const cx = (width + hudWidth) * 0.5 + Math.min(8, width * 0.02);
    const cy = height * 0.5;
    const maxRadiusPx = Math.max(60, Math.min((width - hudWidth) * 0.5 - 12, height * 0.44));
    const orbitForecast = game.phase === "orbit" ? predictOrbitPath() : null;
    const craftRadiusKm = magnitude(game.position);
    const craftAltitudeKm = Math.max(0, craftRadiusKm - EARTH_RADIUS_KM);
    let orbitApogeeAltitudeKm = craftAltitudeKm;
    if (orbitForecast && orbitForecast.points.length) {
      for (const point of orbitForecast.points) {
        orbitApogeeAltitudeKm = Math.max(orbitApogeeAltitudeKm, magnitude(point) - EARTH_RADIUS_KM);
      }
    }
    // Log-distance compression keeps LEO close to Earth while letting the camera zoom out toward GEO.
    const withViewMargin = (altitudeKm, fraction) => altitudeKm + 100 + altitudeKm * fraction;
    const viewAltitudeKm = Math.max(
      START_VIEW_ALTITUDE_KM,
      withViewMargin(craftAltitudeKm, 0.1),
      withViewMargin(orbitApogeeAltitudeKm, 0.06)
    );
    const earthZoomFraction = clamp(
      Math.log(viewAltitudeKm / START_VIEW_ALTITUDE_KM) /
        Math.log(GEO_ALTITUDE_KM / START_VIEW_ALTITUDE_KM),
      0,
      2
    );
    const earthScreenFraction = clamp(
      EARTH_SCREEN_RADIUS_FRACTION -
        (EARTH_SCREEN_RADIUS_FRACTION - EARTH_GEO_SCREEN_RADIUS_FRACTION) * earthZoomFraction,
      EARTH_MIN_SCREEN_RADIUS_FRACTION,
      EARTH_SCREEN_RADIUS_FRACTION
    );
    const earthRadiusPx = maxRadiusPx * earthScreenFraction;
    const radialLogSpan = Math.log1p(viewAltitudeKm / RADIAL_LOG_REFERENCE_ALTITUDE_KM);

    const radiusToScreen = (radiusKm) => {
      if (radiusKm < EARTH_RADIUS_KM) {
        return earthRadiusPx * Math.max(0, radiusKm) / EARTH_RADIUS_KM;
      }
      const altitude = radiusKm - EARTH_RADIUS_KM;
      const fraction = Math.log1p(altitude / RADIAL_LOG_REFERENCE_ALTITUDE_KM) / radialLogSpan;
      return earthRadiusPx + (maxRadiusPx - earthRadiusPx) * fraction;
    };
    // Log-distance compression keeps LEO close to Earth while letting the camera zoom out toward GEO.
    const toScreen = (p) => {
      const radius = Math.hypot(p[0], p[1]);
      if (radius <= 0) return [cx, cy];
      const screenRadius = radiusToScreen(radius);
      return [cx + (p[0] / radius) * screenRadius, cy - (p[1] / radius) * screenRadius];
    };
    const scale = earthRadiusPx / EARTH_RADIUS_KM;
    viewGeometry = { cx, cy, earthRadiusPx };

    drawOrbitGuides(cx, cy, radiusToScreen, maxRadiusPx);
    drawAtmosphere(cx, cy, radiusToScreen, earthRadiusPx);
    drawEarth(cx, cy, earthRadiusPx);
    drawSunMarker(game.sunDirection, cx, cy, earthRadiusPx, maxRadiusPx);
    drawGroundStations(toScreen, scale);
    drawTrail(toScreen);
    drawSatelliteTrajectories(toScreen);
    drawOtherSatellites(toScreen, scale);
    drawFutureOrbit(toScreen, orbitForecast);
    drawLinkLines(toScreen);
    drawLaunchAim(toScreen, scale);
    drawAntennaLobe(toScreen, scale);
    drawThrustFlame(toScreen, scale);
    drawSpacecraft(toScreen, scale);
    drawExplosion(toScreen);
    drawCanvasHud(cx, cy, earthRadiusPx, hudWidth);
    drawCollisionWarning(orbitForecast, cx, cy, earthRadiusPx, hudWidth);
  }

  function drawStars() {
    for (const star of stars) {
      ctx.globalAlpha = star.alpha;
      ctx.fillStyle = "#dce8ff";
      ctx.beginPath();
      ctx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawOrbitGuides(cx, cy, radiusToScreen, maxRadiusPx) {
    ctx.save();
    ctx.strokeStyle = "rgba(166, 190, 231, 0.16)";
    ctx.lineWidth = 1;
    for (const altitude of [200, 2000, 10000, GEO_ALTITUDE_KM]) {
      const radius = radiusToScreen(EARTH_RADIUS_KM + altitude);
      if (radius <= maxRadiusPx * 1.02) {
        ctx.beginPath();
        ctx.setLineDash(altitude === 200 ? [3, 5] : [1, 7]);
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();
        if (altitude === GEO_ALTITUDE_KM) {
          canvasLabel("GEO", cx + radius * Math.SQRT1_2, cy - radius * Math.SQRT1_2 - 8, "rgba(166, 190, 231, 0.58)", 8);
        }
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawAtmosphere(cx, cy, radiusToScreen, earthRadiusPx) {
    const topRadius = radiusToScreen(EARTH_RADIUS_KM + ATMOSPHERE_TOP_KM);
    if (topRadius <= earthRadiusPx) return;
    // Opacity/density increases from the top of the atmospheric layer down to Earth's surface.
    const layer = ctx.createRadialGradient(cx, cy, earthRadiusPx, cx, cy, topRadius);
    layer.addColorStop(0, "rgba(96, 186, 255, 0.58)");
    layer.addColorStop(0.6, "rgba(84, 170, 250, 0.28)");
    layer.addColorStop(1, "rgba(72, 154, 245, 0)");
    ctx.save();
    ctx.fillStyle = layer;
    ctx.beginPath();
    ctx.arc(cx, cy, topRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(142, 204, 255, 0.3)";
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, topRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawEarth(cx, cy, radius) {
    const globe = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.42, radius * 0.08, cx, cy, radius);
    globe.addColorStop(0, "#4ea8e8");
    globe.addColorStop(0.55, "#1762a1");
    globe.addColorStop(1, "#071d45");
    ctx.fillStyle = globe;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.98, 0, Math.PI * 2);
    ctx.clip();
    // Positive world rotation is counterclockwise on this top-down map.
    ctx.rotate(-earthRotationRadians());
    ctx.fillStyle = "rgba(82, 171, 120, 0.8)";
    ctx.beginPath();
    ctx.moveTo(-radius * 0.65, -radius * 0.42);
    ctx.bezierCurveTo(-radius * 0.85, -radius * 0.75, -radius * 0.3, -radius * 0.75, -radius * 0.18, -radius * 0.45);
    ctx.bezierCurveTo(-radius * 0.02, -radius * 0.22, -radius * 0.36, -radius * 0.08, -radius * 0.48, radius * 0.02);
    ctx.bezierCurveTo(-radius * 0.68, radius * 0.08, -radius * 0.76, -radius * 0.18, -radius * 0.65, -radius * 0.42);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(radius * 0.13, -radius * 0.56);
    ctx.bezierCurveTo(radius * 0.5, -radius * 0.72, radius * 0.7, -radius * 0.42, radius * 0.48, -radius * 0.2);
    ctx.bezierCurveTo(radius * 0.27, -radius * 0.02, radius * 0.18, radius * 0.12, radius * 0.4, radius * 0.31);
    ctx.bezierCurveTo(radius * 0.2, radius * 0.6, -radius * 0.05, radius * 0.42, radius * 0.03, radius * 0.11);
    ctx.bezierCurveTo(-radius * 0.04, -radius * 0.1, radius * 0.03, -radius * 0.35, radius * 0.13, -radius * 0.56);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(143, 208, 255, 0.66)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(223, 238, 255, 0.88)";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("EARTH", cx, cy + radius * 0.78);
  }

  function drawSunMarker(direction, cx, cy, earthRadiusPx, maxRadiusPx) {
    const distance = Math.max(earthRadiusPx * 1.55, maxRadiusPx * 1.08);
    const x = cx + direction[0] * distance;
    const y = cy - direction[1] * distance;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 26);
    glow.addColorStop(0, "rgba(255, 225, 141, 0.8)");
    glow.addColorStop(1, "rgba(255, 198, 93, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd66e";
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    canvasLabel("SUN", x, y + 20, "#ffe8a6", 9);
  }

  function drawGroundStations(toScreen, scale) {
    const interactive = isStationPlacementAllowed();
    for (const station of stationDefinitions()) {
      const [x, y] = toScreen(station.position);
      const color = station.id === "tx" ? "#ffb866" : "#62d8d1";
      const normal = station.normal;
      const active = interactive && (stationDrag?.id === station.id ||
        (!stationDrag && hoveredStationId === station.id));
      ctx.save();
      if (interactive) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = active ? 0.95 : 0.5;
        ctx.lineWidth = active ? 2 : 1.2;
        ctx.setLineDash(active ? [] : [3, 3]);
        ctx.beginPath();
        ctx.arc(x, y, active ? 11 : 8.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + normal[0] * 14, y - normal[1] * 14);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, active ? 4.8 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      const label = active ? `${station.id} · DRAG` : station.id;
      canvasLabel(label, x + normal[0] * 19, y - normal[1] * 19 + 3, color, 10);
      ctx.restore();
    }
  }

  function drawTrail(toScreen) {
    if (game.trail.length < 2) return;
    ctx.save();
    ctx.strokeStyle = "rgba(192, 211, 250, 0.52)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    game.trail.forEach((point, index) => {
      const [x, y] = toScreen(point);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  function predictOrbitPath() {
    if (game.phase !== "orbit") return null;
    const position = game.position;
    const velocity = game.velocity;
    const r = magnitude(position);
    const speed = magnitude(velocity);
    if (r <= 0 || speed <= 0) return null;

    const specificEnergy = speed * speed / 2 - MU_EARTH / r;
    if (specificEnergy >= 0) return { points: [], collision: false, period: Infinity, bound: false };

    const semiMajor = -MU_EARTH / (2 * specificEnergy);
    const period = 2 * Math.PI * Math.sqrt(semiMajor ** 3 / MU_EARTH);
    const h = position[0] * velocity[1] - position[1] * velocity[0];
    const ex = velocity[1] * h / MU_EARTH - position[0] / r;
    const ey = -velocity[0] * h / MU_EARTH - position[1] / r;
    const eccentricity = Math.hypot(ex, ey);
    const collision = semiMajor * (1 - eccentricity) <= EARTH_RADIUS_KM;
    const ecc = Math.min(eccentricity, 0.999999);

    let px;
    let py;
    if (eccentricity > 1e-7) {
      px = ex / eccentricity;
      py = ey / eccentricity;
    } else {
      const rhat = normalize(position);
      px = rhat[0];
      py = rhat[1];
    }
    const qx = h >= 0 ? -py : py;
    const qy = h >= 0 ? px : -px;
    const nu0 = Math.atan2(
      position[0] * qx + position[1] * qy,
      position[0] * px + position[1] * py
    );
    const E0 = Math.atan2(Math.sqrt(1 - ecc * ecc) * Math.sin(nu0), ecc + Math.cos(nu0));
    const M0 = E0 - ecc * Math.sin(E0);
    const meanMotion = 2 * Math.PI / period;
    const sqrtOneMinusE2 = Math.sqrt(1 - ecc * ecc);
    const samples = 180;
    const points = [];

    for (let i = 0; i <= samples; i += 1) {
      const t = period * i / samples;
      const M = M0 + meanMotion * t;
      let E = M;
      for (let iter = 0; iter < 12; iter += 1) {
        const delta = (E - ecc * Math.sin(E) - M) / (1 - ecc * Math.cos(E));
        E -= delta;
        if (Math.abs(delta) < 1e-8) break;
      }
      const xp = semiMajor * (Math.cos(E) - ecc);
      const yp = semiMajor * sqrtOneMinusE2 * Math.sin(E);
      points.push([xp * px + yp * qx, xp * py + yp * qy]);
    }
    return { points, collision, period, bound: true };
  }

  function drawFutureOrbit(toScreen, forecast) {
    if (!forecast || forecast.points.length < 2) return;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 170);
    ctx.save();
    ctx.strokeStyle = forecast.collision
      ? `rgba(255, 92, 108, ${0.62 + 0.25 * pulse})`
      : "rgba(126, 214, 255, 0.55)";
    ctx.lineWidth = forecast.collision ? 1.8 : 1.4;
    ctx.setLineDash(forecast.collision ? [6, 4] : [5, 6]);
    ctx.lineDashOffset = -((performance.now() / 55) % 11);
    ctx.beginPath();
    forecast.points.forEach((point, index) => {
      const [x, y] = toScreen(point);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    if (forecast.collision) {
      let closest = forecast.points[0];
      let closestRadius = Infinity;
      for (const point of forecast.points) {
        const pointRadius = magnitude(point);
        if (pointRadius < closestRadius) {
          closestRadius = pointRadius;
          closest = point;
        }
      }
      const [mx, my] = toScreen(closest);
      ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(255, 120, 132, ${0.55 + 0.45 * pulse})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx, my, 5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 4, my - 4);
      ctx.lineTo(mx + 4, my + 4);
      ctx.moveTo(mx + 4, my - 4);
      ctx.lineTo(mx - 4, my + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCollisionWarning(forecast, cx, cy, earthRadiusPx, hudWidth) {
    if (!forecast || !forecast.collision) return;
    const compact = width < 520;
    const fontSize = compact ? 12 : 16;
    const text = "COLLISION DETECTED";
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 150);
    const boxHeight = compact ? 28 : 34;
    const minX = 10 + hudWidth + 8;
    const availableWidth = Math.max(80, width - minX - 8);
    ctx.save();
    ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
    const boxWidth = Math.min(availableWidth, ctx.measureText(text).width + (compact ? 22 : 34));
    const boxX = clamp(cx - boxWidth / 2, minX, Math.max(minX, width - boxWidth - 8));
    const boxY = clamp(cy + earthRadiusPx + (compact ? 14 : 24), 12, height - boxHeight - 10);
    ctx.globalAlpha = 0.35 + 0.65 * pulse;
    ctx.fillStyle = "rgba(88, 10, 20, 0.9)";
    ctx.strokeStyle = "rgba(255, 96, 112, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffe3e6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, boxX + boxWidth / 2, boxY + boxHeight / 2, boxWidth - 10);
    ctx.restore();
  }

  function satelliteTrajectoryFraction(sat) {
    const level = upgrades.collision;
    if (level <= 0) return 0;
    const highOrbit = sat.perigeeAltKm > 1000;
    if (level === 1) return highOrbit ? 1 / 12 : 0;
    if (level === 2) return highOrbit ? 1 / 4 : 1 / 12;
    return 1;
  }

  function drawSatelliteTrajectories(toScreen) {
    if (upgrades.collision <= 0 || !game.satellites.length) return;
    ctx.save();
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = "rgba(255, 190, 112, 0.42)";
    for (const sat of game.satellites) {
      const fraction = satelliteTrajectoryFraction(sat);
      if (fraction <= 0) continue;
      const duration = (Math.PI * 2 / sat.meanMotion) * fraction;
      const segments = fraction >= 1 ? 72 : fraction >= 0.25 ? 36 : 18;
      ctx.beginPath();
      for (let i = 0; i <= segments; i += 1) {
        const point = satellitePositionAt(sat, game.simSeconds + duration * (i / segments));
        const [x, y] = toScreen(point);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOtherSatellites(toScreen, scale) {
    if (!game.satellites.length) return;
    const size = clamp(1.8 + scale * 45, 2.4, 4.2);
    ctx.save();
    for (const sat of game.satellites) {
      if (!sat.position) continue;
      const [x, y] = toScreen(sat.position);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "rgba(255, 186, 104, 0.95)";
      ctx.strokeStyle = "rgba(255, 223, 166, 0.8)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawExplosion(toScreen) {
    if (!game.explosion) return;
    const elapsed = (performance.now() - game.explosion.startTime) / 1000;
    if (elapsed > 2.6) return;
    const [x, y] = toScreen(game.explosion.position);
    ctx.save();
    const flash = Math.max(0, 1 - elapsed / 0.5);
    if (flash > 0) {
      const radius = 8 + elapsed * 55;
      const glow = ctx.createRadialGradient(x, y, 1, x, y, radius);
      glow.addColorStop(0, `rgba(255, 250, 220, ${0.95 * flash})`);
      glow.addColorStop(0.35, `rgba(255, 177, 74, ${0.75 * flash})`);
      glow.addColorStop(1, "rgba(255, 90, 40, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    const ringAlpha = Math.max(0, 1 - elapsed / 1.0);
    if (ringAlpha > 0) {
      ctx.strokeStyle = `rgba(255, 196, 120, ${0.75 * ringAlpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 6 + elapsed * 75, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const particle of game.explosion.particles) {
      if (elapsed >= particle.life) continue;
      const alpha = 1 - elapsed / particle.life;
      const px = x + Math.cos(particle.angle) * particle.speed * elapsed;
      const py = y + Math.sin(particle.angle) * particle.speed * elapsed + 24 * elapsed * elapsed;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(px, py, particle.size * (0.6 + 0.4 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLinkLines(toScreen) {
    if (game.phase !== "orbit") return;
    const links = game.tx && game.rx ? game : { ...game, ...calculateLinks() };
    for (const station of stationDefinitions()) {
      const link = links[station.id];
      if (!link || !link.visible) continue;
      const [sx, sy] = toScreen(station.position);
      const [cx, cy] = toScreen(game.position);
      const good = link.margin >= 0;
      ctx.save();
      ctx.strokeStyle = good ? "rgba(109, 232, 171, 0.8)" : "rgba(255, 171, 108, 0.62)";
      ctx.lineWidth = good ? 2 : 1;
      ctx.setLineDash(good ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawLaunchAim(toScreen, scale) {
    if (game.phase !== "ready" && game.phase !== "launch") return;
    const radial = normalize(game.position);
    const tangent = [-radial[1], radial[0]];
    const pitch = radians(game.launchPitchDeg);
    const direction = add(mul(tangent, Math.cos(pitch)), mul(radial, Math.sin(pitch)));
    const [x, y] = toScreen(game.position);
    const length = Math.max(28, EARTH_RADIUS_KM * scale * 0.48);
    const color = game.phase === "launch" && heldKeys.has("Space") ? "#ffae58" : "#fff1bd";
    const endX = x + direction[0] * length;
    const endY = y - direction[1] * length;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = game.phase === "launch" && heldKeys.has("Space") ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    const screenDirection = [direction[0], -direction[1]];
    const perpendicular = [-screenDirection[1], screenDirection[0]];
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(endX - screenDirection[0] * 10 + perpendicular[0] * 5, endY - screenDirection[1] * 10 + perpendicular[1] * 5);
    ctx.lineTo(endX - screenDirection[0] * 10 - perpendicular[0] * 5, endY - screenDirection[1] * 10 - perpendicular[1] * 5);
    ctx.closePath();
    ctx.fill();
    canvasLabel(`${Math.round(game.launchPitchDeg)}°`, endX, endY - 12, color, 10);
  }

  function drawThrustFlame(toScreen, scale) {
    if (game.phase !== "orbit") return;
    if (!heldKeys.has("Space") || game.craftFuel <= 0 || game.battery <= 0.05) return;
    const [x, y] = toScreen(game.position);
    const size = clamp(6 + Math.log2(Math.max(1, scale * 1200)), 6, 13);
    const thrust = thrustDirection();
    // Thrust fires along `thrust`; exhaust flame trails in the opposite direction.
    // Rigidly tied to the same screen rotation as the spacecraft and antenna lobe.
    const exhaustAngle = Math.atan2(thrust[1], -thrust[0]);
    const base = size * 0.55;
    const halfWidth = size * 0.62;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(exhaustAngle);
    ctx.shadowColor = "rgba(255, 140, 55, 0.85)";
    ctx.shadowBlur = size * 0.9;
    const drawTongue = (length, width, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(base, -halfWidth * width);
      ctx.quadraticCurveTo(base + length * 0.55, -halfWidth * width * 0.85, base + length, 0);
      ctx.quadraticCurveTo(base + length * 0.55, halfWidth * width * 0.85, base, halfWidth * width);
      ctx.closePath();
      ctx.fill();
    };
    const outerLength = size * (2.2 + Math.random() * 1.3);
    const outerFill = ctx.createLinearGradient(base, 0, base + outerLength, 0);
    outerFill.addColorStop(0, "rgba(255, 214, 120, 0.96)");
    outerFill.addColorStop(0.4, "rgba(255, 150, 60, 0.8)");
    outerFill.addColorStop(1, "rgba(255, 82, 28, 0)");
    drawTongue(outerLength, 1, outerFill);
    const innerLength = outerLength * (0.55 + Math.random() * 0.12);
    const innerFill = ctx.createLinearGradient(base, 0, base + innerLength, 0);
    innerFill.addColorStop(0, "rgba(255, 252, 235, 0.98)");
    innerFill.addColorStop(0.55, "rgba(255, 224, 140, 0.72)");
    innerFill.addColorStop(1, "rgba(255, 190, 90, 0)");
    drawTongue(innerLength, 0.58, innerFill);
    ctx.restore();
  }

  function drawAntennaLobe(toScreen, scale) {
    if (game.phase !== "orbit") return;
    const comps = componentStats();
    const beamDeg = approximateBeamwidthDeg(comps.txGainDbi);
    const [x, y] = toScreen(game.position);
    const craftSize = clamp(6 + Math.log2(Math.max(1, scale * 1200)), 6, 13);
    const length = Math.max(46, EARTH_RADIUS_KM * scale * 0.42) + craftSize;
    const color = "120, 220, 255";
    const axisAngle = antennaAxisAngle();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-axisAngle);

    if (beamDeg >= 359) {
      const radius = Math.max(24, craftSize * 2.8);
      const halo = ctx.createRadialGradient(0, 0, craftSize * 0.4, 0, 0, radius);
      halo.addColorStop(0, `rgba(${color}, 0.3)`);
      halo.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${color}, 0.52)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const half = radians(beamDeg) / 2;
      const lobe = ctx.createLinearGradient(craftSize, 0, length, 0);
      lobe.addColorStop(0, `rgba(${color}, 0.34)`);
      lobe.addColorStop(1, `rgba(${color}, 0.03)`);
      ctx.fillStyle = lobe;
      ctx.beginPath();
      ctx.moveTo(craftSize * 0.6, 0);
      ctx.arc(0, 0, length, -half, half);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(${color}, 0.72)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(craftSize * 0.6, 0);
      ctx.lineTo(Math.cos(-half) * length, Math.sin(-half) * length);
      ctx.moveTo(craftSize * 0.6, 0);
      ctx.lineTo(Math.cos(half) * length, Math.sin(half) * length);
      ctx.stroke();

      ctx.strokeStyle = `rgba(${color}, 0.4)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, length, -half, half);
      ctx.stroke();
      ctx.setLineDash([2, 5]);
      ctx.strokeStyle = `rgba(214, 244, 255, 0.38)`;
      ctx.beginPath();
      ctx.moveTo(craftSize, 0);
      ctx.lineTo(length + 6, 0);
      ctx.stroke();
    }
    ctx.restore();

    const labelDir = [Math.cos(axisAngle), -Math.sin(axisAngle)];
    const labelRadius = beamDeg >= 359 ? Math.max(24, craftSize * 2.8) : length;
    const labelText = beamDeg >= 359 ? "OMNI · 3 dB" : beamDeg >= 180 ? "HEMI · 3 dB" : `3 dB · ${Math.round(beamDeg)}°`;
    canvasLabel(
      labelText,
      x + labelDir[0] * (labelRadius + 8),
      y + labelDir[1] * (labelRadius + 8),
      "rgba(165, 232, 255, 0.9)",
      9
    );
  }

  function drawSpacecraft(toScreen, scale) {
    if (game.phase === "ready" || game.phase === "crashed" || game.phase === "destroyed") return;
    const [x, y] = toScreen(game.position);
    const worldAngle = game.phase === "launch"
      ? (() => {
        const radial = normalize(game.position);
        const tangent = [-radial[1], radial[0]];
        const direction = add(mul(tangent, Math.cos(radians(game.launchPitchDeg))), mul(radial, Math.sin(radians(game.launchPitchDeg))));
        return Math.atan2(-direction[1], direction[0]);
      })()
      : Math.atan2(-Math.sin(game.attitude), Math.cos(game.attitude));
    const size = clamp(6 + Math.log2(Math.max(1, scale * 1200)), 6, 13);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(worldAngle);
    if (game.phase === "launch") {
      ctx.fillStyle = "#e7edf7";
      ctx.beginPath();
      ctx.moveTo(size * 1.7, 0);
      ctx.lineTo(-size, -size * 0.55);
      ctx.lineTo(-size * 0.72, 0);
      ctx.lineTo(-size, size * 0.55);
      ctx.closePath();
      ctx.fill();
      if (game.launchFuel > 0 && heldKeys.has("Space")) {
        ctx.fillStyle = "rgba(255, 150, 79, 0.85)";
        ctx.beginPath();
        ctx.moveTo(-size, -size * 0.25);
        ctx.lineTo(-size - size * (1.3 + Math.random() * 0.55), 0);
        ctx.lineTo(-size, size * 0.25);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = "#e8edf7";
      ctx.fillRect(-size * 0.9, -size * 0.45, size * 1.8, size * 0.9);
      ctx.fillStyle = "#e8b960";
      ctx.fillRect(-size * 0.25, -size * 0.72, size * 0.5, size * 1.44);
      ctx.fillStyle = "#5e9dd7";
      ctx.fillRect(-size * 2.2, -size * 0.32, size, size * 0.64);
      ctx.fillRect(size * 1.2, -size * 0.32, size, size * 0.64);
      ctx.strokeStyle = "#fff3c9";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.9);
      ctx.lineTo(0, -size * 2.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCanvasHud(cx, cy, earthRadiusPx, hudWidth) {
    const stats = componentStats();
    const compact = width < 520;
    const panelX = 10;
    const panelY = 10;
    const panelWidth = hudWidth;
    const panelHeight = height - 20;
    const fontSize = compact ? 7 : 8;
    const lineHeight = compact ? 13 : 14;
    const innerX = panelX + 8;
    const innerWidth = panelWidth - 16;
    const tx = game.tx || linkForStation(stationDefinitions()[0]);
    const rx = game.rx || linkForStation(stationDefinitions()[1]);
    const launchFuel = game.phase === "orbit" ? 0 : game.launchFuel;
    const launchFuelMax = launchVehicle().propellantKg;
    let y = panelY + 15;

    ctx.fillStyle = "rgba(5, 11, 23, 0.92)";
    ctx.strokeStyle = "rgba(162, 187, 225, 0.36)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelWidth, panelHeight, 9);
    ctx.fill();
    ctx.stroke();

    const hudLine = (label, value, color = "#e7eefb") => {
      ctx.font = `750 ${fontSize}px system-ui, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#91a6c5";
      ctx.fillText(label, innerX, y);
      ctx.textAlign = "right";
      ctx.fillStyle = color;
      ctx.fillText(value, panelX + panelWidth - 8, y, innerWidth * 0.68);
      y += lineHeight;
    };

    const meter = (label, value, fraction, color) => {
      ctx.font = `750 ${fontSize}px system-ui, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#b9c9e2";
      ctx.fillText(label, innerX, y);
      ctx.textAlign = "right";
      ctx.fillStyle = "#e7eefb";
      ctx.fillText(value, panelX + panelWidth - 8, y, innerWidth * 0.68);
      y += compact ? 3 : 4;
      const barHeight = compact ? 3 : 4;
      ctx.fillStyle = "rgba(180, 199, 230, 0.16)";
      ctx.fillRect(innerX, y, innerWidth, barHeight);
      ctx.fillStyle = color;
      ctx.fillRect(innerX, y, innerWidth * clamp(fraction, 0, 1), barHeight);
      y += compact ? 10 : 11;
    };

    ctx.font = `900 ${compact ? 8 : 9}px system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.fillStyle = "#e8f1ff";
    ctx.fillText("ORBIT RELAY", innerX, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#f4d18c";
    ctx.fillText(game.phase.toUpperCase(), panelX + panelWidth - 8, y);
    y += lineHeight + 2;

    const altitudeKm = Math.max(0, magnitude(game.position) - EARTH_RADIUS_KM);
    const vehicleMassKg = totalVehicleMassKg();
    const gravityRadiusKm = Math.max(EARTH_RADIUS_KM, magnitude(game.position));
    const gravityForceN = vehicleMassKg * (MU_EARTH / gravityRadiusKm ** 2) * 1000;
    const dragForceN = (game.phase === "launch" || game.phase === "orbit")
      ? vehicleMassKg * Math.max(0, game.dragKmS2) * 1000
      : 0;
    let thrustForceN = 0;
    if (game.phase === "launch" && game.launchFuel > 0 && heldKeys.has("Space")) {
      thrustForceN = launchVehicle().thrustN;
    } else if (game.phase === "orbit" && game.craftFuel > 0 && game.battery > 0.05 && heldKeys.has("Space")) {
      thrustForceN = stats.thrusterThrustN;
    }
    const spinDegS = Math.abs(game.spinRate) * (game.phase === "orbit" ? ORBIT_TIME_SCALE : GAME_TIME_SCALE) * timestepMultiplier() * 180 / Math.PI;
    hudLine("ALTITUDE", `${altitudeKm.toFixed(0)} km`);
    hudLine("SPEED", `${magnitude(game.velocity).toFixed(2)} km/s`);
    hudLine("THRUST FORCE", formatForceNewtons(thrustForceN), thrustForceN > 0 ? "#ffbe7a" : "#8f9bb0");
    hudLine("DRAG FORCE", formatForceNewtons(dragForceN), dragForceN > 0 ? "#8bd3ff" : "#8f9bb0");
    hudLine("GRAVITY FORCE", formatForceNewtons(gravityForceN), "#b9cff8");
    hudLine("SPIN", `${spinDegS.toFixed(0)}°/s`);
    hudLine("POWER", `${game.powerDrawW} W · ${game.powerMode}`, "#ffcf8a");
    hudLine("SATELLITES", `${game.satellites.length} tracked`, "#ffcf8a");
    hudLine("MASS", `${Math.round(vehicleMassKg).toLocaleString()} kg`);
    hudLine("BUS", `${upgrades.bus + 1} · ${BUS_TIERS[upgrades.bus].tier}`);
    hudLine("C&DH", `${upgrades.cdh + 1} · ${stats.processingSpeedMultiplier}× · ${formatStorageCapacityMb(stats.dataBufferMb)}`);
    hudLine("THRUSTER", `${upgrades.thruster + 1} · ${THRUSTERS[upgrades.thruster].tier}`);
    hudLine("POWER SRC", `${upgrades.power + 1} · ${POWER_SOURCES[upgrades.power].tier}`);
    hudLine("RX STATION", `${upgrades.rxStation + 1} · ${RX_STATIONS[upgrades.rxStation].tier}`);
    hudLine("FUNDS", formatUsd(career.fundsUsd), "#ffe2a8");
    y += compact ? 1 : 3;

    meter("LV FUEL", game.phase === "orbit" ? "STAGED" : `${Math.round(launchFuel / 1000)}k kg`, launchFuel / launchFuelMax, "#e29a5b");
    meter("PROPELLANT", `${game.craftFuel.toFixed(2)} / ${stats.fuelCapacityL} L`, game.craftFuel / stats.fuelCapacityL, "#6fadd8");
    meter("BATTERY", `${game.battery.toFixed(0)} / ${stats.batteryCapacity} Wh`, game.battery / stats.batteryCapacity, "#78d1a2");
    meter("SCIENCE DATA", `${formatDataAmountMb(game.dataStored)} / ${formatStorageCapacityMb(stats.dataBufferMb)}`, game.dataStored / stats.dataBufferMb, "#85b8f1");

    const linkLine = (name, link) => {
      const lineOfSight = link.visible ? "LOS" : "NO LOS";
      const margin = link.visible ? `${link.margin >= 0 ? "+" : ""}${link.margin.toFixed(1)} dB` : "—";
      const linkColor = !link.visible ? "#8f9bb0" : link.margin >= 0 ? "#7ce1ad" : "#ffad75";
      hudLine(name, `${lineOfSight} · ${margin}`, linkColor);
      const bar = link.visible ? (link.margin + 20) / 40 : 0;
      const barHeight = compact ? 3 : 4;
      ctx.fillStyle = "rgba(180, 199, 230, 0.16)";
      ctx.fillRect(innerX, y - 3, innerWidth, barHeight);
      ctx.fillStyle = linkColor;
      ctx.fillRect(innerX, y - 3, innerWidth * clamp(bar, 0, 1), barHeight);
      y += compact ? 8 : 9;
    };
    linkLine("TX UPLINK", tx);
    linkLine("RX DOWNLINK", rx);
    hudLine("RELAYED", `${career.packages} pkg · ${career.deliveredMb.toFixed(0)} MB`, "#f4d18c");
    const missionPanel = document.querySelector("#mission-log-panel");
    const missionTop = Math.min(Math.ceil(y + 8), height - 108);
    missionPanel.style.top = `${missionTop}px`;
    missionPanel.style.bottom = "auto";
    missionPanel.style.width = `${panelWidth}px`;
    missionPanel.style.height = `${Math.max(84, Math.min(250, height - missionTop - 10))}px`;

    const overPayload = fullSpacecraftMassKg() > launchVehicle().payloadKg;
    const prompt = game.phase === "ready"
      ? overPayload ? "PAYLOAD TOO HEAVY" : "HOLD SPACE TO LAUNCH"
      : game.phase === "launch"
        ? heldKeys.has("Space") ? "SPACE: THRUST · RELEASE TO COAST" : "HOLD SPACE TO THRUST"
        : game.phase === "orbit"
          ? compact
            ? "ARROWS ROTATE · SPACE THRUSTS"
            : "USE ARROWS TO ROTATE"
          : "FLIGHT ENDED";
    const promptFont = compact ? 9 : Math.max(11, Math.min(15, width * 0.02));
    ctx.font = `900 ${promptFont}px system-ui, sans-serif`;
    const promptWidth = ctx.measureText(prompt).width;
    const maxPromptWidth = Math.max(100, width - (panelX + panelWidth) - 24);
    const boxWidth = Math.min(maxPromptWidth, promptWidth + 24);
    const boxHeight = 32;
    const minPromptX = panelX + panelWidth + 8;
    const boxX = clamp(cx - boxWidth / 2, minPromptX, width - boxWidth - 8);
    const boxY = clamp(cy - earthRadiusPx - 42, 12, height - boxHeight - 12);
    ctx.fillStyle = "rgba(5, 12, 25, 0.84)";
    ctx.strokeStyle = game.phase === "ready" ? "rgba(144, 197, 237, 0.72)" : "rgba(255, 195, 115, 0.72)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = game.phase === "ready" ? "#e5f4ff" : "#ffe1b9";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(prompt, boxX + boxWidth / 2, boxY + boxHeight / 2, boxWidth - 10);
  }

  function canvasLabel(text, x, y, color, size = 10, align = "center") {
    ctx.fillStyle = color;
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
  }

  function scoreBreakdownRows() {
    const breakdown = game.scoreBreakdown;
    return [
      ["Altitude", Math.round(breakdown.altitude)],
      ["Uplink telemetry", Math.round(breakdown.uplink)],
      ["Downlink data", Math.round(breakdown.downlink)],
      ["Science packages", Math.round(breakdown.packages)],
      ["Orbit insertion", Math.round(breakdown.orbit)]
    ].filter(([, value]) => value > 0);
  }

  function outcomeLabel() {
    if (game.phase === "destroyed") {
      return `Collision with ${game.collisionName || "satellite"}`;
    }
    if (game.scoreBreakdown.orbit > 0) return "Earth impact";
    return launchVehicle().suborbital ? "Suborbital reentry" : "Launch ended on Earth";
  }

  function hideFlightEndOverlay() {
    const overlay = document.querySelector("#flight-end-overlay");
    if (overlay) overlay.hidden = true;
  }

  function saveRunHighScore(entry) {
    highScores = [...highScores, entry]
      .sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)))
      .slice(0, HIGH_SCORE_LIMIT);
    saveHighScores();
  }

  function renderHighScores(currentRunId) {
    const list = document.querySelector("#high-score-list");
    if (!list) return;
    list.innerHTML = "";
    if (!highScores.length) {
      const item = document.createElement("li");
      item.className = "high-score-empty";
      item.textContent = "No flights recorded yet.";
      list.append(item);
      return;
    }
    highScores.forEach((entry, index) => {
      const item = document.createElement("li");
      item.className = "high-score-item";
      if (entry.id && entry.id === currentRunId) item.classList.add("is-current");
      const rank = document.createElement("span");
      rank.className = "high-score-rank";
      rank.textContent = `${index + 1}`;
      const score = document.createElement("strong");
      score.className = "high-score-points";
      score.textContent = entry.score.toLocaleString();
      const meta = document.createElement("span");
      meta.className = "high-score-meta";
      meta.textContent = `${entry.vehicle || "Unknown vehicle"} · ${entry.outcome || "Flight ended"}`;
      item.append(rank, score, meta);
      list.append(item);
    });
  }

  function showFlightEndOverlay(entry) {
    const overlay = document.querySelector("#flight-end-overlay");
    if (!overlay) return;
    document.querySelector("#final-score-value").textContent = entry.score.toLocaleString();
    document.querySelector("#final-flight-reason").textContent = `${entry.vehicle} · ${entry.outcome} · Max altitude ${entry.maxAltitudeKm.toLocaleString()} km`;
    const breakdown = document.querySelector("#score-breakdown");
    breakdown.innerHTML = "";
    scoreBreakdownRows().forEach(([label, value]) => {
      const row = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = `+${value.toLocaleString()}`;
      row.append(dt, dd);
      breakdown.append(row);
    });
    if (!breakdown.children.length) {
      const empty = document.createElement("div");
      empty.className = "high-score-empty";
      empty.textContent = "No score earned on this run.";
      breakdown.append(empty);
    }
    renderHighScores(game.runId);
    overlay.hidden = false;
  }

  function recordFlightEndIfNeeded() {
    if (game.flightRecorded) return;
    if (game.phase !== "crashed" && game.phase !== "destroyed") return;
    game.flightRecorded = true;
    const finalScore = Math.max(0, Math.round(game.score));
    game.finalScore = finalScore;
    const vehicle = launchVehicle();
    const entry = {
      id: game.runId || `${Date.now()}`,
      score: finalScore,
      vehicle: vehicle.model,
      tier: vehicle.tier,
      outcome: outcomeLabel(),
      packages: game.awardedPackages,
      maxAltitudeKm: Math.round(game.maxAltitudeKm),
      date: new Date().toISOString()
    };
    saveRunHighScore(entry);
    showFlightEndOverlay(entry);
  }

  function refreshUI() {
    const stats = componentStats();
    const scoreEl = document.querySelector("#score-value");
    const scoreText = Math.round(game.score).toLocaleString();
    if (scoreEl.textContent !== scoreText) scoreEl.textContent = scoreText;
    document.querySelector("#packages-value").textContent = career.packages.toLocaleString();
    document.querySelector("#total-data-value").textContent = `${career.deliveredMb.toFixed(1)} MB`;
    const overPayload = fullSpacecraftMassKg() > launchVehicle().payloadKg;
    separateButton.disabled = game.phase !== "launch" || !game.launchIgnited;
    resetStationsButton.disabled = !isStationPlacementAllowed();
    const thrustButton = document.querySelector("#thrust-btn");
    thrustButton.disabled = (game.phase === "ready" && overPayload) ||
      (game.phase !== "ready" && game.phase !== "launch" && game.phase !== "orbit");
    thrustButton.textContent = game.phase === "ready"
      ? (overPayload ? "Payload too heavy" : "Hold to launch · Space")
      : game.phase === "orbit"
        ? "Thrust opposite antenna · Space"
        : "Hold to thrust · Space";
    thrustButton.classList.toggle("is-held", heldKeys.has("Space"));
    document.querySelector("#upgrade-lock").textContent = game.phase === "ready" ? "Available before launch" : "Reset flight to configure";
    renderLaunchProgression();
    renderBusProgression();
    renderCdhProgression();
    renderAntennaProgression();
    renderRxStationProgression();
    renderThrusterProgression();
    renderPowerProgression();
    renderBatteryProgression();
    renderFuelProgression();
    renderUpgrades();
  }

  const CONFIG_LABELS = {
    bus: "bus",
    cdh: "C&DH avionics",
    antenna: "antenna",
    rxStation: "RX station",
    thruster: "thruster",
    power: "power source",
    battery: "battery",
    fuel: "propellant tank",
    launcher: "launch vehicle"
  };

  function configDisplayName(kind, item) {
    return item.model || item.type || item.tier;
  }

  function fillProgressionCell(cell, kind, index, item, unlockHandler, equipHandler) {
    const isEquipped = upgrades[kind] === index;
    const isUnlocked = unlocked[kind].has(index);
    if (isEquipped) {
      cell.textContent = "Equipped";
      const badge = document.createElement("span");
      badge.className = "bus-tier-state";
      badge.textContent = "Current";
      cell.append(badge);
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bus-upgrade-button";
    if (isUnlocked) {
      button.textContent = "Equip";
      button.disabled = game.phase !== "ready";
      button.addEventListener("click", equipHandler);
    } else {
      button.textContent = `Unlock · ${formatUsd(item.cost)}`;
      button.disabled = game.phase !== "ready" || career.fundsUsd < item.cost;
      button.addEventListener("click", unlockHandler);
    }
    cell.append(button);
  }

  function syncCraftConfiguration() {
    const stats = componentStats();
    if (game.phase !== "ready") return;
    game.craftFuel = stats.fuelCapacityL;
    game.battery = stats.batteryCapacity;
    const vehicle = launchVehicle();
    game.launchFuel = vehicle.propellantKg;
    game.position = launchStartPosition(vehicle);
    game.velocity = [0, 0];
    game.trail = [];
    game.atmosphereDepth = 0;
    game.dragKmS2 = 0;
    game.powerDrawW = POWER_WATTS.idle;
    game.powerMode = "IDLE";
  }

  function unlockComponent(kind, index) {
    if (game.phase !== "ready") return;
    const tiers = CONFIG_TIERS[kind];
    const item = tiers[index];
    if (!item || unlocked[kind].has(index) || career.fundsUsd < item.cost) return;
    career.fundsUsd -= item.cost;
    unlocked[kind].add(index);
    upgrades[kind] = index;
    syncCraftConfiguration();
    logEvent(`Unlocked ${CONFIG_LABELS[kind]} Tier ${index + 1}: ${configDisplayName(kind, item)}.`);
    setStatus(`${configDisplayName(kind, item)} unlocked and configured.`);
    refreshUI();
  }

  function equipUnlockedComponent(kind, index) {
    if (game.phase !== "ready") return;
    const item = CONFIG_TIERS[kind][index];
    if (!item || !unlocked[kind].has(index) || upgrades[kind] === index) return;
    upgrades[kind] = index;
    syncCraftConfiguration();
    logEvent(`Configured ${CONFIG_LABELS[kind]} Tier ${index + 1}: ${configDisplayName(kind, item)}.`);
    setStatus(`${configDisplayName(kind, item)} configured.`);
    refreshUI();
  }

  function renderLaunchProgression() {
    const container = document.querySelector("#launcher-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.launcher}|${[...unlocked.launcher].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Launch vehicle progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table launcher-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Launch vehicle (provider)</th><th>Regime &amp; payload spec</th>
        <th>Gameplay feel (insertion, drag &amp; budget)</th><th>Est. cost (USD)</th><th>Hangar</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    LAUNCH_VEHICLES.forEach((vehicle, index) => {
      const row = document.createElement("tr");
      if (index === upgrades.launcher) row.className = "bus-tier-current";
      else if (unlocked.launcher.has(index)) row.className = "bus-tier-owned";
      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${vehicle.tier}`;
      const vehicleCell = document.createElement("td");
      vehicleCell.textContent = vehicle.model;
      const company = document.createElement("span");
      company.textContent = vehicle.company;
      vehicleCell.append(company);
      const spec = document.createElement("td");
      spec.textContent = vehicle.spec;
      const feel = document.createElement("td");
      feel.textContent = vehicle.feel;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(vehicle.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "launcher",
        index,
        vehicle,
        () => unlockComponent("launcher", index),
        () => equipUnlockedComponent("launcher", index)
      );
      [tier, vehicleCell, spec, feel, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 is included with the starter program. Unlocking a vehicle adds it to your hangar permanently, and every unlocked vehicle stays selectable. The Tier 1 sounding rocket is suborbital and cannot sustain orbit.";
    container.append(note);
  }

  function renderBusProgression() {
    const container = document.querySelector("#bus-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.bus}|${[...unlocked.bus].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Spacecraft bus progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Bus (company)</th><th>Payload mass / volume</th>
        <th>Power</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    BUS_TIERS.forEach((bus, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.bus;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.bus.has(index)) row.className = "bus-tier-owned";
      const values = [
        `${index + 1}. ${bus.tier}`,
        `${bus.model} (${bus.company})`,
        bus.payload,
        bus.power,
        formatUsd(bus.cost)
      ];
      values.forEach((value, cellIndex) => {
        const cell = document.createElement("td");
        if (cellIndex === 1) {
          cell.textContent = bus.model;
          const company = document.createElement("span");
          company.textContent = bus.company;
          cell.append(company);
        } else {
          cell.textContent = value;
        }
        row.append(cell);
      });

      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "bus",
        index,
        bus,
        () => unlockComponent("bus", index),
        () => equipUnlockedComponent("bus", index)
      );
      row.append(progression);
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Vendor payload and power figures shown as provided; dry mass and power scaling are simplified gameplay values. Tier 1 is included with the starter spacecraft. Unlocked buses stay in your hangar, so any owned tier can be equipped before launch.";
    container.append(note);
  }

  function renderCdhProgression() {
    const container = document.querySelector("#cdh-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.cdh}|${[...unlocked.cdh].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "C&DH avionics progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table cdh-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>C&amp;DH avionics (company)</th>
        <th>CPU / MCU / FPGA speed, cores &amp; acceleration</th><th>Total storage</th>
        <th>Mass</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    CDH_TIERS.forEach((cdh, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.cdh;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.cdh.has(index)) row.className = "bus-tier-owned";

      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${cdh.tier}`;
      const avionicsCell = document.createElement("td");
      avionicsCell.textContent = cdh.model;
      const company = document.createElement("span");
      company.textContent = cdh.company;
      avionicsCell.append(company);
      const cpu = document.createElement("td");
      cpu.textContent = cdh.cpu;
      const storage = document.createElement("td");
      storage.textContent = cdh.storage;
      const mass = document.createElement("td");
      mass.textContent = `${cdh.massKg} kg`;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(cdh.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "cdh",
        index,
        cdh,
        () => unlockComponent("cdh", index),
        () => equipUnlockedComponent("cdh", index)
      );
      [tier, avionicsCell, cpu, storage, mass, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 NanoMind A3200 is included with the starter spacecraft. Unlocked C&DH avionics stay in your hangar. Supplied CPU and storage specifications are shown as provided; in-game storage capacities and processing multipliers are simplified for playable transfer times. Faster C&DH scales uplink and downlink rates, while larger storage raises the science data buffer limit. Gameplay speed multipliers are 1×, 1.4×, 2.4×, 3.5×, and 6×; Tier 4 storage uses a representative midpoint within its supplied range.";
    container.append(note);
  }

  function renderAntennaProgression() {
    const container = document.querySelector("#antenna-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.antenna}|${[...unlocked.antenna].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Antenna progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table tx-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Antenna (company)</th><th>Band &amp; gain</th>
        <th>Beam / pointing feel</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    ANTENNAS.forEach((antenna, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.antenna;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.antenna.has(index)) row.className = "bus-tier-owned";

      const tierCell = document.createElement("td");
      tierCell.textContent = `Tier ${index + 1}`;
      const antennaCell = document.createElement("td");
      antennaCell.textContent = antenna.type;
      const model = document.createElement("span");
      model.textContent = `${antenna.model} · ${antenna.company}`;
      antennaCell.append(model);
      const bandCell = document.createElement("td");
      bandCell.textContent = antenna.bandGain;
      const pointingCell = document.createElement("td");
      pointingCell.textContent = antenna.pointing;
      const costCell = document.createElement("td");
      costCell.textContent = formatUsd(antenna.cost);
      const progressionCell = document.createElement("td");
      fillProgressionCell(
        progressionCell,
        "antenna",
        index,
        antenna,
        () => unlockComponent("antenna", index),
        () => equipUnlockedComponent("antenna", index)
      );
      [tierCell, antennaCell, bandCell, pointingCell, costCell, progressionCell].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 Hemispherical is included with the starter spacecraft. Unlocked antennas stay in your hangar. Beam behavior follows the supplied descriptions; unspecified gain, beamwidth, power-draw, and rate values are gameplay assumptions. Link budgets are illustrative.";
    container.append(note);
  }

  function renderRxStationProgression() {
    const container = document.querySelector("#rx-station-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.rxStation}|${[...unlocked.rxStation].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "RX station progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table rx-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>RX station (example / class)</th><th>Dish / hardware &amp; band</th>
        <th>Coverage &amp; link feel</th><th>Downlink rate</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    RX_STATIONS.forEach((station, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.rxStation;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.rxStation.has(index)) row.className = "bus-tier-owned";

      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${station.tier}`;
      const stationCell = document.createElement("td");
      stationCell.textContent = station.model;
      const examples = document.createElement("span");
      examples.textContent = station.examples;
      stationCell.append(examples);
      const hardware = document.createElement("td");
      hardware.textContent = station.hardware;
      const feel = document.createElement("td");
      feel.textContent = station.feel;
      const rate = document.createElement("td");
      rate.textContent = `${station.downlinkRateScale.toFixed(1)}×`;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(station.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "rxStation",
        index,
        station,
        () => unlockComponent("rxStation", index),
        () => equipUnlockedComponent("rxStation", index)
      );
      [tier, stationCell, hardware, feel, rate, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 Portable User Terminal is included with the starter network. Unlocked RX stations stay available before launch. RX stations are ground infrastructure and add no spacecraft mass; supplied descriptions are shown as provided. Downlink throughput scales by 1.0×, 1.8×, 3.2×, 6.0×, and 11.0×, and RX ground gain uses 31, 41.5, 48, 51.5, and 57.6 dBi for link margin (tracking is simplified).";
    container.append(note);
  }

  function renderThrusterProgression() {
    const container = document.querySelector("#thruster-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.thruster}|${[...unlocked.thruster].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Thruster progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table thruster-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Thruster (company)</th><th>Class &amp; thrust</th>
        <th>Isp / power feel</th><th>Mass</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    THRUSTERS.forEach((thruster, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.thruster;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.thruster.has(index)) row.className = "bus-tier-owned";

      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${thruster.tier}`;
      const thrusterCell = document.createElement("td");
      thrusterCell.textContent = thruster.model;
      const company = document.createElement("span");
      company.textContent = thruster.company;
      thrusterCell.append(company);
      const classThrust = document.createElement("td");
      classThrust.textContent = thruster.classThrust;
      const ispPower = document.createElement("td");
      ispPower.textContent = thruster.ispPower;
      const mass = document.createElement("td");
      mass.textContent = `${thruster.massKg} kg`;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(thruster.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "thruster",
        index,
        thruster,
        () => unlockComponent("thruster", index),
        () => equipUnlockedComponent("thruster", index)
      );
      [tier, thrusterCell, classThrust, ispPower, mass, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 NPT30-I2 is included with the starter spacecraft. Unlocked thrusters stay in your hangar. Catalog thrust and Isp/power descriptions are shown as supplied; in-game thrust force, Isp-based propellant flow, and electrical draw are scaled for playable burns. Unspecified chemical-thruster power draw and Tier 4–5 Isp are gameplay estimates.";
    container.append(note);
  }

  function renderPowerProgression() {
    const container = document.querySelector("#power-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.power}|${[...unlocked.power].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Power source progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table power-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Power source (company)</th><th>Output / architecture</th>
        <th>Eclipse / pointing feel</th><th>Mass</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    POWER_SOURCES.forEach((source, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.power;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.power.has(index)) row.className = "bus-tier-owned";

      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${source.tier}`;
      const sourceCell = document.createElement("td");
      sourceCell.textContent = source.model;
      const company = document.createElement("span");
      company.textContent = source.company;
      sourceCell.append(company);
      const output = document.createElement("td");
      output.textContent = source.output;
      const eclipseFeel = document.createElement("td");
      eclipseFeel.textContent = source.eclipseFeel;
      const mass = document.createElement("td");
      mass.textContent = `${source.massKg} kg`;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(source.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "power",
        index,
        source,
        () => unlockComponent("power", index),
        () => equipUnlockedComponent("power", index)
      );
      [tier, sourceCell, output, eclipseFeel, mass, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 body-mounted panels are included with the starter spacecraft. Unlocked power sources stay in your hangar. Catalog output and eclipse/pointing descriptions are shown as supplied; solar arrays only charge in sunlight, while radioisotope and fission sources charge continuously. Gameplay wattage is simplified and scales with the equipped bus, and Tier 3/5 game outputs are estimates.";
    container.append(note);
  }

  function renderBatteryProgression() {
    const container = document.querySelector("#battery-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.battery}|${[...unlocked.battery].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Battery progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table battery-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Battery Pack (company)</th><th>Chemistry &amp; capacity</th>
        <th>Gameplay feel (eclipse, discharge &amp; mass)</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    BATTERY_TIERS.forEach((battery, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.battery;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.battery.has(index)) row.className = "bus-tier-owned";

      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${battery.tier}`;
      const batteryCell = document.createElement("td");
      batteryCell.textContent = battery.model;
      const company = document.createElement("span");
      company.textContent = battery.company;
      batteryCell.append(company);
      const capacity = document.createElement("td");
      capacity.textContent = battery.capacity;
      const feel = document.createElement("td");
      feel.textContent = battery.feel;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(battery.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "battery",
        index,
        battery,
        () => unlockComponent("battery", index),
        () => equipUnlockedComponent("battery", index)
      );
      [tier, batteryCell, capacity, feel, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 is included with the starter spacecraft. Unlocked battery packs stay in your hangar. Tiers 4–5 use approximate multi-kWh gameplay capacity and mass figures because only class-level values were provided. Battery capacity is tracked in watt-hour-equivalent gameplay units.";
    container.append(note);
  }

  function renderFuelProgression() {
    const container = document.querySelector("#fuel-progression");
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${upgrades.fuel}|${[...unlocked.fuel].join(",")}`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.innerHTML = "";

    const title = document.createElement("h3");
    title.className = "progression-title";
    title.textContent = "Propellant tank progression";
    container.append(title);
    const scroll = document.createElement("div");
    scroll.className = "bus-table-scroll";
    const table = document.createElement("table");
    table.className = "bus-table fuel-table";
    table.innerHTML = `
      <thead><tr>
        <th>Tier</th><th>Tank (company)</th><th>Capacity &amp; architecture</th>
        <th>MEOP / dry mass</th><th>Est. cost (USD)</th><th>Progression</th>
      </tr></thead>`;
    const body = document.createElement("tbody");
    FUEL_TANKS.forEach((tank, index) => {
      const row = document.createElement("tr");
      const isCurrent = index === upgrades.fuel;
      if (isCurrent) row.className = "bus-tier-current";
      else if (unlocked.fuel.has(index)) row.className = "bus-tier-owned";

      const tier = document.createElement("td");
      tier.textContent = `${index + 1}. ${tank.tier}`;
      const tankCell = document.createElement("td");
      tankCell.textContent = tank.model;
      const company = document.createElement("span");
      company.textContent = tank.company;
      tankCell.append(company);
      const capacity = document.createElement("td");
      capacity.textContent = tank.capacity;
      const pressureMass = document.createElement("td");
      pressureMass.textContent = tank.pressureMass;
      const cost = document.createElement("td");
      cost.textContent = formatUsd(tank.cost);
      const progression = document.createElement("td");
      fillProgressionCell(
        progression,
        "fuel",
        index,
        tank,
        () => unlockComponent("fuel", index),
        () => equipUnlockedComponent("fuel", index)
      );
      [tier, tankCell, capacity, pressureMass, cost, progression].forEach((cell) => row.append(cell));
      body.append(row);
    });
    table.append(body);
    scroll.append(table);
    container.append(scroll);

    const note = document.createElement("p");
    note.className = "bus-data-note";
    note.textContent = "Tier 1 is included. Unlocked tanks stay in your hangar. Tank propellant is shown in liters and modeled at 1 kg/L for gameplay; where dry mass is not supplied, the game uses an approximate gameplay mass.";
    container.append(note);
  }

  function renderUpgrades() {
    const signature = `${game.phase}|${Math.floor(career.fundsUsd)}|${Object.values(upgrades).join(",")}`;
    if (signature === lastUpgradeSignature) return;
    lastUpgradeSignature = signature;
    const grid = document.querySelector("#upgrade-grid");
    const canBuy = game.phase === "ready";
    grid.innerHTML = "";
    Object.entries(UPGRADE_INFO).forEach(([key, info]) => {
      if (key === "launcher") return;
      const level = upgrades[key];
      const card = document.createElement("article");
      card.className = "upgrade-card";
      const detail = upgradeEffect(key);
      const cost = info.costs[level];
      card.innerHTML = `<h3>${info.name}</h3><p>${info.description}</p><span class="upgrade-level">Level ${level} / ${info.max} · ${detail}</span>`;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = cost === undefined ? "MAX LEVEL" : `Upgrade · ${formatUsd(cost)}`;
      button.disabled = !canBuy || cost === undefined || career.fundsUsd < cost;
      button.setAttribute("aria-label", cost === undefined ? `${info.name} max level` : `Upgrade ${info.name} for ${formatUsd(cost)}`);
      button.addEventListener("click", () => buyUpgrade(key));
      card.append(button);
      grid.append(card);
    });
  }

  function upgradeEffect(key) {
    if (key === "collision") {
      return [
        "No satellite tracking",
        ">1000 km · short tracks",
        ">1000 km · medium / ≤1000 km · short",
        "All satellites · full-period tracks"
      ][upgrades.collision];
    }
    return "";
  }

  function buyUpgrade(key) {
    if (game.phase !== "ready" || !UPGRADE_INFO[key] || key === "launcher") return;
    const info = UPGRADE_INFO[key];
    const cost = info.costs[upgrades[key]];
    if (cost === undefined || career.fundsUsd < cost) return;
    career.fundsUsd -= cost;
    upgrades[key] += 1;
    const stats = componentStats();
    game.craftFuel = stats.fuelCapacityL;
    game.battery = stats.batteryCapacity;
    logEvent(`${info.name} upgraded to level ${upgrades[key]}.`);
    setStatus(`${info.name} upgraded. Configure another component or launch.`);
    refreshUI();
  }

  function handleKeyDown(event) {
    const key = event.key;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(key)) event.preventDefault();
    if (key.toLowerCase() === "x" && game.phase === "launch" && !event.repeat) {
      separateVehicle();
      return;
    }
    if (key === " ") {
      heldKeys.add("Space");
      document.querySelector("#thrust-btn").classList.add("is-held");
      if (game.phase === "ready") {
        startLaunch();
      } else if (game.phase === "launch" && !game.launchIgnited) {
        game.launchIgnited = true;
        logEvent("Launch engine ignition.");
      }
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) {
      heldKeys.add(key);
    }
  }

  function handleKeyUp(event) {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
      heldKeys.delete(event.key);
    }
    if (event.key === " ") {
      heldKeys.delete("Space");
      document.querySelector("#thrust-btn").classList.remove("is-held");
    }
  }

  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", () => {
    heldKeys.clear();
    finishStationDrag();
    document.querySelector("#thrust-btn").classList.remove("is-held");
  });
  separateButton.addEventListener("click", separateVehicle);
  document.querySelector("#reset-flight-btn").addEventListener("click", resetFlight);
  document.querySelector("#flight-end-reset-btn").addEventListener("click", resetFlight);
  resetStationsButton.addEventListener("click", resetStationPlacement);

  canvas.addEventListener("pointerdown", (event) => {
    if (!isStationPlacementAllowed()) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const station = stationAtCanvasPoint(canvasPointFromEvent(event));
    if (!station) return;
    event.preventDefault();
    stationDrag = { id: station.id, pointerId: event.pointerId };
    hoveredStationId = station.id;
    if (canvas.setPointerCapture && event.pointerId !== undefined) {
      canvas.setPointerCapture(event.pointerId);
    }
    canvas.style.cursor = "grabbing";
  });
  canvas.addEventListener("pointermove", (event) => {
    if (stationDrag) {
      if (event.pointerId !== stationDrag.pointerId) return;
      updateStationDrag(event);
      return;
    }
    if (!isStationPlacementAllowed()) {
      hoveredStationId = null;
      canvas.style.cursor = "";
      return;
    }
    const station = stationAtCanvasPoint(canvasPointFromEvent(event));
    hoveredStationId = station ? station.id : null;
    canvas.style.cursor = station ? "grab" : "";
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!stationDrag || event.pointerId !== stationDrag.pointerId) return;
    updateStationDrag(event);
    finishStationDrag(event);
  });
  canvas.addEventListener("pointercancel", (event) => {
    if (stationDrag && event.pointerId === stationDrag.pointerId) finishStationDrag(event);
  });
  canvas.addEventListener("lostpointercapture", (event) => {
    if (stationDrag && event.pointerId === stationDrag.pointerId) finishStationDrag();
  });
  canvas.addEventListener("pointerleave", () => {
    if (stationDrag) return;
    hoveredStationId = null;
    canvas.style.cursor = "";
  });

  const timestepUpButton = document.querySelector("#timestep-up");
  const timestepDownButton = document.querySelector("#timestep-down");
  const timestepValueEl = document.querySelector("#timestep-value");
  const updateTimestepUI = () => {
    const multiplier = timestepMultiplier();
    timestepValueEl.textContent = multiplier >= 1 ? `×${multiplier}` : `×1/${Math.round(1 / multiplier)}`;
    timestepUpButton.disabled = timestepExponent >= MAX_TIMESTEP_EXPONENT;
    timestepDownButton.disabled = timestepExponent <= MIN_TIMESTEP_EXPONENT;
  };
  timestepUpButton.addEventListener("click", (event) => {
    if (timestepExponent >= MAX_TIMESTEP_EXPONENT) return;
    timestepExponent += 1;
    updateTimestepUI();
    event.currentTarget.blur();
  });
  timestepDownButton.addEventListener("click", (event) => {
    if (timestepExponent <= MIN_TIMESTEP_EXPONENT) return;
    timestepExponent -= 1;
    updateTimestepUI();
    event.currentTarget.blur();
  });
  updateTimestepUI();

  const thrustButton = document.querySelector("#thrust-btn");
  const setTouchThrust = (active, event) => {
    event.preventDefault();
    if (active) {
      heldKeys.add("Space");
      thrustButton.classList.add("is-held");
      if (game.phase === "ready") {
        startLaunch();
      } else if (game.phase === "launch" && !game.launchIgnited) {
        game.launchIgnited = true;
        logEvent("Launch engine ignition.");
      }
      if (thrustButton.setPointerCapture && event.pointerId !== undefined) thrustButton.setPointerCapture(event.pointerId);
    } else {
      heldKeys.delete("Space");
      thrustButton.classList.remove("is-held");
    }
  };
  thrustButton.addEventListener("pointerdown", (event) => setTouchThrust(true, event));
  thrustButton.addEventListener("pointerup", (event) => setTouchThrust(false, event));
  thrustButton.addEventListener("pointercancel", (event) => setTouchThrust(false, event));
  thrustButton.addEventListener("lostpointercapture", (event) => setTouchThrust(false, event));

  document.querySelectorAll("[data-game-key]").forEach((button) => {
    const key = button.getAttribute("data-game-key");
    const down = (event) => {
      event.preventDefault();
      heldKeys.add(key);
      button.classList.add("is-held");
      if (button.setPointerCapture && event.pointerId !== undefined) button.setPointerCapture(event.pointerId);
    };
    const up = (event) => {
      event.preventDefault();
      heldKeys.delete(key);
      button.classList.remove("is-held");
    };
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
    button.addEventListener("lostpointercapture", up);
  });

  window.addEventListener("resize", drawGame);
  refreshUI();
  requestAnimationFrame(stepFrame);
})();
