# VoltTwin EV Simulator

Real-time Full-Vehicle EV Digital Twin and Hardware-in-the-Loop (HIL) engineering workbench combining a 20 Hz SI electro-thermal & environmental physics solver, 12-component subsystem health degradation models, online XGBoost inference, FastAPI WebSocket + REST APIs, and a persistent 60 FPS Three.js WebGL CAD viewport.

## System Architecture & Data Flow

```text
+---------------------------------------------------------------------------------+
| Backend (/backend — Python 3.13, FastAPI, NumPy, XGBoost)                       |
|                                                                                 |
|  VehicleProfile (SI) + EnvironmentConfig + RouteSample + PartSpecs + FaultFlags |
|         |                                                                       |
|         v  (Fixed timestep dt = 0.05s / 20 Hz, 0.5x / 1x / 2x / 5x scale)  |
|  Environment Coupling (Barometric rho, Wind Vector, Friction mu, HVAC Draw)     |
|  + Longitudinal Drivetrain + 16-Module ECM/Thermal ODEs                         |
|  + 12-Part Health & Degradation Engine (thermal cycling, wear rate, DTC emission)|
|         |                                                                       |
|         v  (O(1) Causal Ring Buffer -> 23 leakage-free features)                |
|  XGBoost Inference (< 5 ms via Booster.inplace_predict)                         |
|         |                                                                       |
|         v  (20 Hz JSON conforming to shared/telemetry_contract.json)            |
|  FastAPI WS /ws/telemetry  <===>  Low-latency JSON Control Command Queue        |
+---------------------------------------------------------------------------------+
          |                                                           ^
          v  ws://localhost:8000/ws/telemetry + REST APIs             | commands
+---------------------------------------------------------------------------------+
| Frontend (/frontend — Vite, React, TypeScript strict, Tailwind CSS, Three.js)   |
|                                                                                 |
|  useVoltTwinSocket.ts                                                           |
|   ├── Immediate ref push ──> ViewportEngine (12 interactive 3D assemblies,      |
|   │                          exploded CAD view, isolation, weather FX)          |
|   └── Throttled UI sync  ──> 5-Tab Engineering Workbench (Overview, Parts &     |
|                              Health, Environment, Fault Lab, Design Studio v2)|
+---------------------------------------------------------------------------------+
```

- **Shared Contract**: [`shared/telemetry_contract.json`](shared/telemetry_contract.json) defines the JSON Schema Draft 2020-12 payload for 20 Hz telemetry frames (`timestamp`, `speed_kmh`, `grade_pct`, `motor_power_kw`, `regen_power_kw`, `torque_nm`, `motor_rpm`, `pack_voltage_v`, `pack_current_a`, `soc_pct`, `remaining_range_km`, `thermal_risk_score`, `active_faults`, 16 battery `modules`, nested `environment`, 12 `parts`, `vehicle_health_score`, and `active_dtc_alerts`).
- **5-Tab Engineering Workbench**:
  - **Overview**: Pack bus voltage sparkline, SoC arc gauge, ML vs ARAI range comparison, power/regen selector (`L0–L3`), route elevation profile (`Urban`, `Expressway`, `Ghat Climb`), powertrain readouts, and subsystem health summary.
  - **Parts & Health**: Categorized 12-part component tree across 4 subsystem groups (`Energy Storage`, `Power Electronics`, `Drivetrain & Thermal`, `Chassis & Friction`), 3D exploded CAD slider/toggle, part isolation, circular SoH inspector, active DTCs, backend self-test (`POST /api/health/parts/{part_id}/inspect`), and repair action.
  - **Environment**: 5 one-click climate presets (`Nominal City`, `Indian Summer Heatwave`, `Monsoon Ghat`, `Himalayan Winter`, `Rough Highway Headwind`), sliders for ambient temperature (`-10°C` to `50°C`), humidity, wind speed & heading, altitude (`0–4,500 m`), road surface traction (`Dry Asphalt`, `Wet Monsoon`, `Rough Gravel`, `Snow / Ice`), cabin HVAC setpoint/mode, and live aero/friction/HVAC impact readouts.
  - **Fault Lab**: Stress scenario presets, HV pack thermal overload toggle, per-part fault switches, XGBoost thermal risk gauge, clickable automotive DTC alerts jumping straight into 3D inspection, and live event log with fault reset.
  - **Design Studio v2**: 24 swappable EV hardware assemblies organized across 6 beginner-friendly categories (`Energy & Charging`, `Powertrain & Drive`, `Power Electronics & Control`, `Thermal & Cabin`, `Chassis, Brakes & Tyres`, `Body, Safety & Smart Tech`), 5 Indian EV prototypes (`Tata Nexon.ev 45`, `Tata Punch.ev 40`, `Maruti e VITARA 49`, `Maruti e VITARA 61`, `Beginner Custom Starter`) with parametric 3D CAD chassis morphing, `Simple` / `Pro Specs` inspection, automated BOM & compatibility validation with `Auto-Fix`, live digital-twin synchronization (`Apply & Drive`), and an automated 4-suite Indian EV Test Bench (`0-100 km/h Acceleration`, `Real-World Indian Mixed Range`, `45°C Indian Summer Thermal Soak`, and `Speed-Breaker & Rough Road Clearance`).

## 12-Part EV Health Architecture & Environmental Physics

### Environmental Coupling (`backend/app/physics/environment.py`)
- Barometric altitude model scales ambient air density $\rho(h, T_{\text{amb}})$ for exact aerodynamic drag calculations from `0 m` to `5,000 m`.
- Relative airflow speed accounts for directional wind projection $v_{\text{rel}} = \max(0, v_{\text{veh}} + v_{\text{wind}} \cos\theta_{\text{wind}})$.
- Road surfaces (`dry_asphalt`, `wet_monsoon`, `gravel_rough`, `snow_ice`) adjust tyre friction limit $\mu$, rolling resistance multiplier $C_{rr}$, and suspension excitation.
- Cabin HVAC compressor load couples ambient temperature, solar load ($\text{W/m}^2$), humidity, and cabin setpoint (`16–28 °C`) onto the HV DC bus.

### 12 Tracked EV Subsystems (`backend/app/physics/parts_health.py`)
1. `battery_pack` — 400V Skateboard Battery Pack (16 thermal/ECM modules)
2. `bms_controller` — BMS Controller & Balancing Board
3. `obc_charger` — On-Board Charger & Charge Port
4. `traction_inverter` — HV Traction Inverter (IGBT / SiC)
5. `dcdc_converter` — HV-to-12V DC-DC Converter
6. `hv_busbar_harness` — High-Voltage Orange Busbar Harness
7. `pmsm_motor` — Permanent Magnet Synchronous Motor & Gearset
8. `cooling_loop` — Dual-Loop Liquid Radiator & Pump
9. `hvac_heat_pump` — Cabin HVAC Heat Pump & Compressor
10. `brake_system` — Hydraulic Friction Brake Discs & Calipers
11. `suspension_struts` — Front/Rear Damper Struts & Mounts
12. `tyres_hubs` — Low-Crr / All-Terrain Tyres & Wheel Hubs

### Longitudinal Drivetrain & Battery ECM (`backend/app/physics/drivetrain.py`, `backend/app/physics/battery.py`)
With road grade angle $\theta = \arctan(\text{grade\_pct} / 100)$ and $g = 9.80665\text{ m/s}^2$:

$$F_{\text{drag}} = \frac{1}{2} \rho C_d A v_{\text{rel}}^2, \qquad F_{\text{roll}} = C_{rr} m g \cos(\theta), \qquad F_{\text{grade}} = m g \sin(\theta)$$

Each of the 16 battery modules evolves under a 1st-order ECM with Arrhenius internal resistance $R_{0,i}(T_i)$ and coupled conductive/coolant/ambient thermal ODEs.

## REST & WebSocket API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `WS` | `/ws/telemetry` | 20 Hz bi-directional telemetry stream (`session_id`), live controls, and zero-mismatch `inspect_part` checks |
| `WS` | `/ws/design/v2` | Live 24-part Design Studio v2 state, compatibility validation, build apply, and test-bench channel |
| `GET` | `/api/health` | Service readiness, ML bundle load state, and tick frequency |
| `GET` | `/api/health/vehicle` | Aggregate `vehicle_health_score`, active DTCs, and per-subsystem health averages (`?session_id=`) |
| `GET` | `/api/health/parts` | Live telemetry, wear rate, efficiency, status, and DTC codes for all 12 core parts (`?session_id=`) |
| `GET` | `/api/health/parts/{part_id}` | Detailed operating limits, active hardware spec label, and maintenance action (`?session_id=`) |
| `POST` | `/api/health/parts/{part_id}/inspect` | Runs part self-test checks against the active live session and returns `PASS`/`WARN`/`FAIL` |
| `GET` | `/api/presets` | Vehicle platform specs (`compact_suv_30`, `compact_suv_45`) and custom bounds |
| `GET` | `/api/routes` | Cached elevation & target-speed profiles for `urban_stop_go`, `expressway_cruise`, and `ghat_climb` |
| `GET` | `/api/environment` | Current atmospheric, road surface, and HVAC settings plus selectable metadata options (`?session_id=`) |
| `PUT` | `/api/environment` | Applies environment updates or climate presets across REST and active WS sessions |
| `GET` | `/api/environment/presets` | Lists the 5 climate scenario presets and full environmental configs |
| `GET` | `/api/design/catalog` | Returns the legacy 12-part swappable hardware specification catalog (`mass`, `cost`, `efficiency`) |
| `POST` | `/api/design/apply` | Applies a legacy custom build spec dictionary (`part_specs`, `preset_id`) to active simulators |
| `GET` | `/api/design/v2/catalog` | Returns the 6-category, 24-part Design Studio v2 hardware catalog (cached) |
| `GET` | `/api/design/v2/prototypes` | Returns the 5 Indian EV prototype definitions and parametric proportions (cached) |
| `GET` | `/api/design/v2/state` | Returns the current 24-part Design Studio v2 build state, BOM, and mapped simulator profile |
| `POST` | `/api/design/v2/prototypes/{prototype_id}/load` | Loads a 24-part Indian EV prototype into REST & active WS simulators |
| `POST` | `/api/design/v2/validate` | Validates a 24-part build for BOM completeness, HV/LV compatibility, MIDC range, and auto-fix patches |
| `POST` | `/api/design/v2/apply` | Applies a custom 24-part build directly to live REST & WS digital twin sessions |
| `POST` | `/api/design/v2/test-bench` | Executes the 4-benchmark Indian EV performance, range, thermal soak, and clearance suite |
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
- Vite WebGL Workbench: `http://localhost:5173`

### 4. Verification Commands
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v

cd ..\frontend
.\node_modules\.bin\tsc.cmd --noEmit -p tsconfig.app.json
npm.cmd run lint
npm.cmd run build
```
