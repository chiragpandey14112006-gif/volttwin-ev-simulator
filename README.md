# VoltTwin EV Simulator

Real-time Full-Vehicle EV Digital Twin and Hardware-in-the-Loop (HIL) engineering workbench combining a 20 Hz SI electro-thermal & environmental physics solver, 24-component hardware telemetry & degradation models, online XGBoost inference, AC/DC charging & Indian corridor TCO/aging engines, FastAPI WebSocket + REST APIs, SQLite build persistence + PDF reporting, an offline deterministic engineering assistant (`Ask VoltTwin`), and a 60 FPS Three.js WebGL CAD viewport.

## System Architecture & Data Flow

```text
+---------------------------------------------------------------------------------+
| Backend (/backend — Python 3.13, FastAPI, NumPy, XGBoost, SQLite, ReportLab)    |
|                                                                                 |
|  VehicleProfile (SI) + EnvironmentConfig + RouteSample + 24-Part Specs + Faults |
|         |                                                                       |
|         v  (Fixed timestep dt = 0.05s / 20 Hz, 0.5x / 1x / 2x / 5x scale)       |
|  Environment Coupling (Barometric rho, Wind Vector, Friction mu, HVAC Draw)     |
|  + Longitudinal Drivetrain + 16-Module ECM/Thermal ODEs                         |
|  + CC-CV AC/DC Charging Solver & CCS2 Pin Thermal Model (INR Tariff + GST)      |
|  + 24-Part Live Sensor Telemetry & Degradation Engine (`parts` + `all_parts`)    |
|         |                                                                       |
|         v  (O(1) Causal Ring Buffer -> 23 leakage-free features)                |
|  XGBoost Inference (< 5 ms via Booster.inplace_predict)                         |
|         |                                                                       |
|         v  (20 Hz JSON conforming to shared/telemetry_contract.json)            |
|  FastAPI WS /ws/telemetry  <===>  REST APIs (Compare, TCO, Missions, CSV, AI)   |
+---------------------------------------------------------------------------------+
          |                                                           ^
          v  ws://localhost:8000/ws/telemetry + REST APIs             | commands
+---------------------------------------------------------------------------------+
| Frontend (/frontend — Vite, React, TypeScript strict, Tailwind CSS, Three.js)   |
|                                                                                 |
|  useVoltTwinSocket.ts (+ pure-software CSV Rec & Replay controller)             |
|   ├── Immediate ref push ──> ViewportEngine (24-part 3D rig, CAD moving road,   |
|   │                          grade pitch tilt, CCS2 charging FX, weather FX)    |
|   └── Throttled UI sync  ──> 8-Tab CAD Workbench + Hints + Auto-Demo Kiosk      |
|                              + Lab Missions Modal + Ask VoltTwin Drawer         |
+---------------------------------------------------------------------------------+
```

- **Shared Contract**: [`shared/telemetry_contract.json`](shared/telemetry_contract.json) defines the JSON Schema Draft 2020-12 payload for 20 Hz telemetry frames (`timestamp`, `speed_kmh`, `grade_pct`, `motor_power_kw`, `regen_power_kw`, `torque_nm`, `motor_rpm`, `pack_voltage_v`, `pack_current_a`, `soc_pct`, `remaining_range_km`, `thermal_risk_score`, `active_faults`, 16 battery `modules`, nested `environment`, 12 legacy `parts`, all 24 `all_parts` telemetry streams, `vehicle_health_score`, `active_dtc_alerts`, and `charging`).
- **8-Tab Engineering Workbench & Kiosk Tools**:
  - **Overview**: Pack bus voltage sparkline, SoC arc gauge, ML vs MIDC range comparison, power/regen selector (`L0–L3`), route elevation selector (`Urban`, `Expressway`, `Ghat Climb`, plus 4 Indian corridors: `Mumbai-Pune Expressway & Lonavala Ghat`, `Bengaluru Outer Ring Road Traffic`, `Delhi-Jaipur NH48 Highway`, and `Manali-Rohtang Pass Climb`), powertrain readouts, and subsystem health summary.
  - **Parts & Health**: All 24 live EV parts grouped across 4 subsystems (`Energy Storage`, `Power Electronics`, `Drivetrain & Thermal`, `Chassis & Friction`) with instant search, non-nominal alert filter, 3D exploded CAD slider/toggle, part isolation, circular SoH inspector, active DTCs, backend self-test (`POST /api/health/parts/{part_id}/inspect`), and repair actions.
  - **Environment**: 5 one-click climate presets (`Nominal City`, `Indian Summer Heatwave`, `Monsoon Ghat`, `Himalayan Winter`, `Rough Highway Headwind`), atmospheric/altitude (`0–4,500 m`), wind vector, road surface traction (`Dry Asphalt`, `Wet Monsoon`, `Rough Gravel`, `Snow / Ice`), cabin HVAC setpoint/mode, and live aero/friction/HVAC impact readouts.
  - **Fault Lab**: Stress scenario presets, HV pack thermal overload toggle, per-part fault switches, XGBoost thermal risk gauge (with Auto-Demo focus highlight), clickable automotive DTC alerts jumping straight into 3D inspection, and live event log with fault reset.
  - **Charging**: Live AC & DC fast-charging simulator (`3.3 kW Home Socket`, `7.2 kW AC Wallbox`, `60 kW Highway DC`, `120 kW Ultra-Fast DC`) honoring vehicle OBC/CCS2 limits, CC-CV taper chart, connector pin thermal throttling, active radiator fan speed-up, INR billing (₹7/kWh home, ₹19/kWh public DC + 18% GST, 9 AM–4 PM solar discount toggle), and animated 3D CCS2 cable pulses.
  - **TCO & Aging**: Interactive Indian EV vs Petrol (₹105/L baseline) running cost & 5-year TCO savings calculator (`POST /api/economics/tco`), CO₂ avoided, home/public DC charging mix slider, and physics-informed 5-year / 1,00,000 km SoH battery degradation curve (LFP vs NMC, climate heat, DC ratio).
  - **Compare**: Side-by-side 2-build comparison workspace (`POST /api/design/compare`) comparing prototypes or custom Design Studio builds across Range, Price (`₹ Lakhs`), 0–100 km/h, 45°C Thermal Safety, Curb Mass, and `₹/km` running cost with 1-click *Load Into Live Twin*.
  - **Design Studio v2 + Saved Garage & PDF Certificates**: 24 swappable EV hardware assemblies across 6 categories, 5 Indian EV baselines (`Tata Nexon.ev 45`, `Tata Punch.ev 40`, `Maruti e VITARA 49`, `Maruti e VITARA 61`, `Beginner Custom Starter`) with parametric 3D CAD morphing, `Simple`/`Pro Specs` views, BOM compatibility checker + `Auto-Fix`, `Apply & Drive`, automated 4-suite Indian EV Test Bench, local SQLite Saved Garage (`volttwin_garage.db`), JSON export, and 1-click branded 2-page PDF Engineering Test Certificates (`POST /api/reports/pdf`).
  - **Guided Lab Missions (`Missions`)**: 4 timed hands-on engineering challenges (`Hidden DTC Rescue (90s)`, `₹14.5L 45°C Thermal Survivor`, `Lonavala Ghat Regen Mastery`, `Himalayan Winter Range Target`) with live 3-point checklists and win/fail scoring.
  - **Software CSV Record & Replay (`Rec CSV` / `Replay CSV`)**: Pure-software 20 Hz telemetry recording to `.csv` download and offline CSV upload replay (`POST /api/telemetry/csv/parse`) driving the 3D twin and live charts with pause/scrub controls.
  - **3D Moving Road & Dynamic Chassis Pitch (`Road Motion`)**: Optional subtle dark CAD moving road strip scrolling at exact vehicle `speed_kmh` beneath spinning wheels, longitudinal pitch tilt matching `grade_pct`, and front/rear suspension squat/dive compression.
  - **1-Click `Auto-Demo` Kiosk Mode & Global `Hints` Toggle**: Global `Hints ON/OFF` toggle revealing concise <=12-word physical descriptions across complex controls, plus a 1-click 7-step `Auto-Demo` tour orbiting the 3D twin, climbing Lonavala Ghat, injecting a coolant fault, highlighting XGBoost risk escalation, exploding the hot battery pack, running Auto-Repair, and switching to 60 kW DC fast charging (exits cleanly on any mouse click or keypress).
  - **Ask VoltTwin Drawer (`Ask VoltTwin`)**: Collapsible right-edge engineering advisor (`POST /api/assistant/ask`) reading live 20 Hz telemetry, environment traction/HVAC losses, active DTCs, and the 24-part BOM via an offline deterministic reasoning engine (plus optional `GEMINI_API_KEY` synthesis hook).

### 3D WebGL CAD Engine, Part Bench & Showcase Mode (`/frontend/src/engine`)

- **6 Procedural Body Archetypes & Parametric Morphing (`vehicle/archetypes/`)**: Live switching between `compact_suv`, `coupe_suv`, `hatchback`, `fastback_sedan`, `micro_ev`, and `pickup_utility` shells with smooth interpolation across `wheelbase_mm`, `track_width_mm`, `ground_clearance_mm`, `roof_height_mm`, front fascia style, 6 GPU-instanced alloy wheel spoke packages, paint finishes, and aero trim—paired with deterministic `.dispose()` resource teardown on every vehicle swap.
- **24 Mechanical Sub-Assemblies & GPU Instancing (`engine/parts/`, `thermalShader.ts`)**: Detailed hierarchical sub-assemblies across HV Battery Pack (extruded crash tray, bolted cover plate with 34 hex fasteners, 96 instanced cylindrical cell cores & terminal caps, instanced copper busbar straps, BDU contactors/pyro-fuse/MSD, serpentine cold plate), Electric Drive Unit (split cast-aluminum motor casing, 24 copper hairpin stator coils, spinning IPM rotor with instanced pole strips, 8.9:1 helical reduction gearset, CV half-shafts), Power Electronics (SiC 6-pack inverter, DC-link film capacitor bank, gate driver PCB, OBC, DC-DC converter, PDU, armored HV connectors with instanced flange bolts & heatsink fins), Thermal Management loops, and Double-Wishbone / Multi-Link Suspension & Cross-Drilled Brakes driven by live PBR thermal shaders.
- **Precision Picking, Standalone Part Bench & Live Section-Cut (`PartInspectionBench.ts`)**: Throttled hover picking with projected 2D SVG leader callouts, single-click framing, double-click (or Design Builder shortcut) entry into the **Standalone Part Inspection Bench** turntable featuring millimeter dimension reticles, **0–100% Internal Sub-Assembly Explode**, and an interactive **X / Y / Z Cross-Section Clipping Plane**, plus live **Center-of-Gravity (CoG)** & front/rear axle weight bias visualization in Design Studio.
- **60 FPS Showcase Reel Mode (`TopCommandBar.tsx` `Reel` & `showcaseReel.ts`)**: One-click cinema toggle (`Reel`) that hides workbench chrome and runs a seamless, loopable 60 FPS polar camera choreography across vehicle architecture morph, body X-ray peel, full 24-part chassis explode, standalone HV Battery & EDU macro bench internal-explode + cross-section slices, and 45°C thermal live telemetry (`ESC` or click `Exit Reel` to return).

## Physical & Simulation Engines (`/backend`)

- **Environmental Coupling (`backend/app/physics/environment.py`)**: Barometric altitude air density $\rho(h, T_{\text{amb}})$, directional headwind projection, road friction $\mu$ / rolling resistance multipliers, and HV-coupled HVAC draw.
- **Drivetrain, Charging & Battery ECM (`backend/app/physics/drivetrain.py`, `charging.py`, `battery.py`)**: Longitudinal grade/drag/rolling/regen equations, 16-module Arrhenius ECM thermal ODEs, and CC-CV fast-charging thermal management.
- **24-Part Health Engine (`backend/app/physics/parts_health.py`)**: Real-time wear rates, component temperatures, efficiency curves, DTC alerts, and sensor channels across all 24 Design Studio parts.

## REST & WebSocket API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `WS` | `/ws/telemetry` | 20 Hz bi-directional telemetry stream (`session_id`, `parts`, `all_parts`, `charging`) and live commands |
| `WS` | `/ws/design/v2` | Live 24-part Design Studio v2 state, compatibility validation, build apply, and test-bench channel |
| `GET` | `/api/health` | Service readiness, ML bundle load state, and tick frequency |
| `GET` | `/api/health/vehicle` | Aggregate `vehicle_health_score`, active DTCs, and per-subsystem health averages (`?session_id=`) |
| `GET` | `/api/health/parts` | Live telemetry, wear rate, efficiency, status, and DTC codes for all 12 legacy parts (`?session_id=`) |
| `GET` | `/api/health/all-parts` | Live 20 Hz sensor telemetry across all 24 Design Studio parts (`?session_id=`) |
| `GET` | `/api/health/parts/{part_id}` | Detailed operating limits, active hardware spec label, and maintenance action (`?session_id=`) |
| `POST` | `/api/health/parts/{part_id}/inspect` | Runs part self-test checks against the active live session and returns `PASS`/`WARN`/`FAIL` |
| `GET` | `/api/presets` | Vehicle platform specs (`compact_suv_30`, `compact_suv_45`) and custom bounds |
| `GET` | `/api/routes` | Elevation & target-speed profiles across standard routes and 4 Indian highway corridors |
| `GET` | `/api/charging/profiles` | Charger profiles, vehicle OBC/CCS2 limits, CC-CV curve preview, and live charging session state |
| `POST` | `/api/economics/tco` | Computes EV vs petrol running costs, 5-year INR savings, CO₂ avoided, and 1,00,000 km SoH aging curve |
| `GET/PUT` | `/api/environment`, `/api/environment/presets` | Reads/updates atmospheric, road surface, and HVAC settings across REST & WS sessions |
| `GET/POST` | `/api/design/catalog`, `/api/design/apply` | Legacy 12-part swappable catalog and spec patch endpoints |
| `GET/POST` | `/api/design/v2/*` | 24-part catalog, Indian EV prototypes, compatibility validator, compare (`POST /api/design/compare`), apply, and 4-suite benchmark |
| `GET/POST/DELETE` | `/api/garage/builds*` | Local SQLite Saved Garage CRUD + loading saved builds into active digital-twin sessions |
| `POST` | `/api/reports/pdf` | Generates a 2-page branded PDF Engineering Test Certificate with 24-part BOM & benchmarks |
| `GET/POST` | `/api/missions*` | Lists, starts, and resets the 4 Guided EV Engineering Lab Missions |
| `POST` | `/api/telemetry/csv/parse` | Pure-software parser converting exported/uploaded `.csv` trip logs into 20 Hz `TelemetryFrame[]` replay sequences |
| `POST` | `/api/assistant/ask` | Deterministic local engineering Q&A engine grounded in live telemetry & BOM (with optional `GEMINI_API_KEY` hook) |
| `GET` | `/api/model-metrics` | Returns stored XGBoost cross-validation metrics (`thermal_risk_model`, `dynamic_range_model`) |

## XGBoost Cross-Validation Metrics

Evaluated via **5-fold `GroupKFold`** grouped strictly by drive `run_id` across `60` physics-simulated runs (`41,400` 1 Hz samples, `0.4658` positive thermal-risk rate, spanning `-5°C` to `48°C` ambients, `24–65 kWh` packs, `air_cooled` specs, and stationary `0 km/h` thermal fault scenarios with nested out-of-fold Platt calibration) from [`backend/app/ml/artifacts/cv_metrics.json`](backend/app/ml/artifacts/cv_metrics.json):

| Model | Target | Metric | Verified Value |
| :--- | :--- | :--- | :--- |
| `thermal_risk_model` | Calibrated thermal event probability (120 s horizon) | ROC-AUC | `0.9424` |
| `thermal_risk_model` | Calibrated thermal event probability (120 s horizon) | F1 Score | `0.8803` |
| `dynamic_range_model` | Remaining driving range (`km`) | MAE | `23.0799 km` |
| `dynamic_range_model` | Remaining driving range (`km`) | RMSE | `36.5735 km` |
| `dynamic_range_model` | Remaining driving range (`km`) | $R^2$ | `0.8149` |

## Configuration Environment Variables (Optional)

- **Backend**:
  - `VOLTTWIN_ALLOWED_ORIGINS`: comma-separated CORS origins (defaults to `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `http://127.0.0.1:4173`).
  - `GEMINI_API_KEY`: optional Google Gemini API key enabling natural-language synthesis over deterministic engineering evidence in `POST /api/assistant/ask`.
- **Frontend**:
  - `VITE_API_URL`: backend REST base URL (defaults to `http://localhost:8000`).
  - `VITE_WS_URL`: telemetry WebSocket URL or origin (defaults to `ws://localhost:8000/ws/telemetry`).

## Local Setup (Windows — Python 3.13 & Node.js)

### 1. Backend Setup & Model Training
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e .
.\.venv\Scripts\python.exe -m app.ml.train_models
```

### 2. Frontend Setup
```powershell
cd frontend
npm.cmd install
```

### 3. Launch Both Services
From the repository root:
```powershell
.\dev.ps1
```
- FastAPI API & WebSocket stream: `http://127.0.0.1:8000` (`ws://localhost:8000/ws/telemetry`)
- Vite WebGL Workbench: `http://127.0.0.1:5173`

### 4. Verification Commands
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v

cd ..\frontend
npx.cmd tsc --noEmit -p tsconfig.app.json
npx.cmd oxlint
npm.cmd run build
```
