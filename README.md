# VoltTwin EV Simulator

Full-vehicle EV Digital Twin and Hardware-in-the-Loop (HIL) engineering workbench combining a 20 Hz SI electro-thermal & environmental physics solver, 24-component hardware telemetry & degradation models, online XGBoost inference, AC/DC charging & Indian corridor TCO/aging engines, FastAPI WebSocket + REST APIs, SQLite build persistence + PDF test reports, an offline engineering advisor (`Ask VoltTwin`), and a Three.js automotive CAD viewport with standalone sub-part teardown inspection.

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
|   ├── Immediate ref push ──> ViewportEngine (6 vehicle archetypes, 24-part rig, |
|   │                          teardown bench, FLIR Ironbow shader, cutaway)      |
|   └── Throttled UI sync  ──> 8-Tab CAE Workbench + Part Bench + Auto-Demo       |
|                              + Lab Missions Modal + Ask VoltTwin Drawer         |
+---------------------------------------------------------------------------------+
```

- **Shared Telemetry Contract**: [`shared/telemetry_contract.json`](shared/telemetry_contract.json) defines the JSON Schema Draft 2020-12 payload for 20 Hz frames (`timestamp`, `speed_kmh`, `grade_pct`, `motor_power_kw`, `regen_power_kw`, `torque_nm`, `motor_rpm`, `pack_voltage_v`, `pack_current_a`, `soc_pct`, `remaining_range_km`, `thermal_risk_score`, `active_faults`, 16 battery `modules`, nested `environment`, 12 legacy `parts`, all 24 `all_parts` telemetry streams, `vehicle_health_score`, `active_dtc_alerts`, and `charging`).
- **8-Tab Automotive CAE Workbench**:
  - **Overview**: Pack bus voltage trace, SoC readout, ML vs MIDC range comparison, power/regen selector (`L0–L3`), route elevation profiles (`Urban`, `Expressway`, `Ghat Climb`, plus 4 Indian corridors: `Mumbai-Pune Expressway & Lonavala Ghat`, `Bengaluru Outer Ring Road Traffic`, `Delhi-Jaipur NH48 Highway`, and `Manali-Rohtang Pass Climb`), powertrain telemetry, and subsystem health summary.
  - **Parts & Health**: All 24 live EV assemblies grouped across subsystems with search filtering, alert filter, 3D exploded CAD slider, part isolation, SoH inspector, active DTCs, backend self-test (`POST /api/health/parts/{part_id}/inspect`), and repair actions.
  - **Environment**: 5 climate presets (`Nominal City`, `Indian Summer Heatwave`, `Monsoon Ghat`, `Himalayan Winter`, `Rough Highway Headwind`), altitude (`0–4,500 m`), wind vector, road surface traction (`Dry Asphalt`, `Wet Monsoon`, `Rough Gravel`, `Snow / Ice`), cabin HVAC setpoint/mode, and live aero/friction/HVAC load readouts.
  - **Fault Lab**: Fault injection test-bench matrix by subsystem, thermal overload toggle, XGBoost thermal risk gauge, clickable DTC alerts, and event log reset.
  - **Charging**: AC & DC fast-charging simulator (`3.3 kW`, `7.2 kW`, `60 kW`, `120 kW`) respecting OBC/CCS2 limits, CC-CV taper chart, connector pin thermal throttling, radiator fan cooling response, INR tariff billing + 18% GST, solar tariff toggle, and 3D CCS2 cable flow visualization.
  - **TCO & Aging**: EV vs Petrol running cost & 5-year TCO savings calculator (`POST /api/economics/tco`), CO₂ avoided, charging mix slider, and 5-year / 1,00,000 km SoH battery aging curve.
  - **Compare**: Side-by-side vehicle comparison workspace (`POST /api/design/compare`) across Range, Price (`₹ Lakhs`), 0–100 km/h, 45°C Thermal Safety, Curb Mass, and `₹/km` running cost.
  - **Design Studio v2 + Saved Garage & PDF Reports**: 24 swappable EV assemblies across 6 categories, 5 Indian EV baselines (`Tata Nexon.ev 45`, `Tata Punch.ev 40`, `Maruti e VITARA 49`, `Maruti e VITARA 61`, `Beginner Custom Starter`), BOM compatibility validation + `Auto-Fix`, `Apply & Drive`, automated 4-suite EV Test Bench, SQLite Saved Garage (`volttwin_garage.db`), JSON export, and 2-page PDF Engineering Test Certificates (`POST /api/reports/pdf`).

## 3D CAD Vehicle Archetypes, Hardware & Teardown Bench (`/frontend/src/engine`)

- **6 Distinct Vehicle Archetypes (`vehicle/archetypes/`)**: Parametric exterior body shells and wheelbases dynamically morphing with zero internal clipping across `compact_suv`, `coupe_suv`, `hatchback`, `fastback_sedan`, `micro_ev`, and `pickup_utility` (distinct fascias, lighting signatures, aero trim, wheel-arch cutouts, and OEM wheel styles in `wheels.ts`) with full GPU resource teardown on swaps.
- **Physical PBR Materials & Studio Lighting (`vehicle/materials.ts`, `ViewportEngine.ts`, `thermalShader.ts`)**: Calibrated clearcoat metallic paint, satin trim cladding, cast aluminum, machined billet steel, brushed copper busbars, XLPE HV orange cable sheathing, EPDM tire rubber, carbon composite, and automotive glass under neutral overhead-softbox studio lighting with tire ambient-occlusion contact shadows and a calibrated 6-stop scientific **FLIR Ironbow** thermal shader (`20°C` to `65°C+`).
- **Multi-Component Mechanical Hardware (`engine/parts/`)**:
  - **Battery & Cold Plate (`batteryAssembly.ts`)**: Extruded aluminum crash-frame tray with perimeter bolt flanges, 16 segmented cell modules + 96 instanced cell cores/caps, insulated copper inter-module busbars, central BMS master PCB + distributed CSC slave boards + isoSPI harnesses, HV contactor/pyrofuse/MSD box, bolted top cover, and bottom serpentine liquid-cooling cold plate with inlet/outlet ports.
  - **Power Electronics (`powerElectronics.ts`)**: Finned die-cast SiC traction inverter housing, bolted top service cover with perimeter M6 fasteners, DC-link film capacitor brick, 3-phase IGBT/SiC power module stack with copper AC terminals, gate driver PCB, onboard charger (OBC), isolated DC-DC converter, HV PDU, and shielded orange HV cables with flanged gland connectors.
  - **Electric Drivetrain (`drivetrainAssembly.ts`)**: Ribbed cast-aluminum PMSM traction motor casing with cooling jacket rings, visible laminated stator core and copper end-windings, spinning IPM rotor with splined output shaft, multi-stage helical reduction gearbox, differential housing, inner/outer pleated CV boots, and forged steel half-shafts.
  - **Thermal Management (`thermalAssembly.ts`)**: Louvered front radiator and AC condenser core with dual electric fan shrouds and curved swept blades, brushless electric coolant pump with volute housing, brazed plate-type battery chiller, 8-port octovalve distribution manifold, routed coolant hoses with metallic clamps, and translucent expansion reservoir.
  - **Chassis, Suspension & Brakes (`chassisSuspension.ts`, `brakesAndWheels.ts`)**: Hydroformed front/rear aluminum subframes with bushing mounts, double-wishbone/multi-link control arms, helical coil springs around hydraulic damper tubes, stabilizer sway bars with end links, EPS rack with corrugated boots & tie-rod ends, cross-drilled vented brake rotors with radial cooling vanes and mounting hats, 6-piston fixed calipers with pads/bridge bolts/bleeders, wheel knuckles, and 5-lug hub bearing flanges.
- **Standalone Engineering Teardown Studio (`PartInspectionBench.ts`, `PartBenchOverlay.tsx`)**:
  - Collapsible **Engineering Part Tree** grouped across 6 subsystems (`Battery`, `Power Electronics`, `Drivetrain`, `Thermal`, `Chassis & Suspension`, `Brakes & Wheels`) exposing both full assemblies and 18 standalone mechanical sub-parts (`subPartId`, `subPartName`, `explodeVector`).
  - Continuous `0–100%` sub-part explode slider, toggleable `X`/`Y`/`Z` axial cutaway clipping plane, raycast hover highlight + click-to-isolate in 3D, calibrated matte graphite measurement floor grid, CAD camera presets (`ISO`, `FRONT`, `SIDE`, `TOP`), and deduplicated GPU geometry/material/texture disposal on clear.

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
