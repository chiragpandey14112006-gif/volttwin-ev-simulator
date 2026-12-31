import asyncio
from contextlib import asynccontextmanager
import copy
from functools import lru_cache
import json
import os
import time
from typing import TypeGuard
import uuid

import anyio
from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.websockets import WebSocketState
from pydantic import ValidationError

from app.api.assistant_routes import router as assistant_router
from app.api.csv_routes import router as csv_router
from app.api.design_routes import router as design_v2_router
from app.api.garage_routes import router as garage_router
from app.api.mission_routes import router as mission_router
from app.api.schemas import (
    AllPartsHealthListResponse,
    ChargingConfigUpdateRequest,
    ChargingProfilesResponse,
    DesignApplyRequest,
    DesignApplyResponse,
    DesignCatalogResponse,
    EnvironmentPresetsResponse,
    EnvironmentResponse,
    EnvironmentUpdateRequest,
    PartDetailResponse,
    PartInspectResponse,
    PartsHealthListResponse,
    VehicleHealthResponse,
)
from app.ml.inference import ModelBundle, create_ml_simulator
from app.physics.battery import FaultFlags
from app.physics.charging import CHARGER_PROFILES, ChargerId, build_cc_cv_curve_preview
from app.physics.economics import (
    TcoCalculationRequest,
    TcoCalculationResponse,
    calculate_ev_tco_and_aging,
)
from app.physics.environment import (
    ENVIRONMENT_PRESETS,
    EnvironmentPresetId,
    HvacMode,
    ROAD_SURFACES,
    SURFACE_ALIASES,
)
from app.physics.parts_health import (
    PART_DEFINITIONS,
    PART_DEF_MAP,
    PartDesignCatalog,
    PartId,
    SubsystemGroup,
)
from app.physics.drivetrain import RegenLevel
from app.physics.profiles import CustomVehicleOverrides, VEHICLE_PRESETS, VehiclePresetId
from app.physics.routes import ROUTE_CATALOG, RouteId, sample_route
from app.physics.simulator import (
    ALLOWED_SPEED_MULTIPLIERS,
    DriveMode,
    EVSimulator,
    FIXED_DT_S,
    SimulationConfig,
)

VALID_MODES: dict[str, DriveMode] = {
    "route": "route",
    "manual": "manual",
    "charging": "charging",
}
VALID_CHARGERS: dict[str, ChargerId] = {key: key for key in CHARGER_PROFILES}
VALID_REGEN_LEVELS: dict[int, RegenLevel] = {0: 0, 1: 1, 2: 2, 3: 3}
VALID_PRESETS: dict[str, VehiclePresetId] = {
    "compact_suv_30": "compact_suv_30",
    "compact_suv_45": "compact_suv_45",
    "custom": "custom",
}
VALID_ROUTES: dict[str, RouteId] = {entry.id: entry.id for entry in ROUTE_CATALOG}
VALID_HVAC_MODES: dict[str, HvacMode] = {
    "off": "off",
    "eco": "eco",
    "comfort": "comfort",
    "defrost": "defrost",
}
VALID_ENV_PRESETS: dict[str, EnvironmentPresetId] = {
    key: key for key in ENVIRONMENT_PRESETS
}


def _is_num(value: object) -> TypeGuard[int | float]:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _load_bundle_for_app(application: FastAPI) -> ModelBundle:
    bundle = getattr(application.state, "model_bundle", None)
    if bundle is None:
        bundle = ModelBundle()
        application.state.model_bundle = bundle
    return bundle


def _get_rest_simulator(application: FastAPI) -> EVSimulator:
    sim = getattr(application.state, "rest_sim", None)
    if sim is None:
        bundle = _load_bundle_for_app(application)
        sim = create_ml_simulator(bundle)
        application.state.rest_sim = sim
    return sim


def _get_ws_sessions(application: FastAPI) -> set["WebSocketSimulationSession"]:
    sessions = getattr(application.state, "ws_sessions", None)
    if sessions is None:
        sessions = set()
        application.state.ws_sessions = sessions
    return sessions


def _resolve_active_sim(request: Request, session_id: str | None = None) -> EVSimulator:
    """Resolve the target live WebSocket simulator by session_id or recency, falling back to rest_sim."""
    sessions = _get_ws_sessions(request.app)
    explicit_id = session_id or request.headers.get("x-session-id")
    if explicit_id:
        for session in list(sessions):
            if session.session_id == explicit_id:
                return session.sim
    if sessions:
        most_recent = max(sessions, key=lambda s: s.last_active_at)
        return most_recent.sim
    return _get_rest_simulator(request.app)


def _resolve_part_id(raw: str) -> PartId:
    for pid in PART_DEF_MAP:
        if pid == raw:
            return pid
    raise HTTPException(status_code=404, detail=f"Unknown part_id: {raw}")


@asynccontextmanager
async def lifespan(application: FastAPI):
    bundle = ModelBundle()
    application.state.model_bundle = bundle
    application.state.rest_sim = create_ml_simulator(bundle)
    application.state.ws_sessions = set()
    yield


DEFAULT_ALLOWED_ORIGINS: tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)


def _resolve_allowed_origins() -> list[str]:
    raw = os.getenv("VOLTTWIN_ALLOWED_ORIGINS", "")
    custom = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return custom if custom else list(DEFAULT_ALLOWED_ORIGINS)


_ALLOWED_ORIGINS = _resolve_allowed_origins()

app = FastAPI(
    title="VoltTwin EV HIL Simulator API",
    version="0.3.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials="*" not in _ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(design_v2_router)
app.include_router(garage_router)
app.include_router(mission_router)
app.include_router(csv_router)
app.include_router(assistant_router)


def _build_route_points(
    route_id: RouteId,
    length_m: float,
    step_m: float,
    speed_time_scale: float,
    base_elevation_m: float = 0.0,
) -> list[dict[str, float]]:
    points: list[dict[str, float]] = []
    elevation_m = base_elevation_m
    distance_m = 0.0
    steps = int(length_m / step_m)
    for idx in range(steps + 1):
        distance_m = idx * step_m
        sample = sample_route(route_id, idx * speed_time_scale, distance_m)
        if idx > 0:
            elevation_m += (sample.grade_pct / 100.0) * step_m
        points.append(
            {
                "distance_m": round(distance_m, 1),
                "elevation_m": round(elevation_m, 2),
                "grade_pct": round(sample.grade_pct, 2),
                "target_speed_kmh": round(sample.target_speed_mps * 3.6, 1),
            }
        )
    return points


class WebSocketSimulationSession:
    """Per-connection simulator state and zero-latency control command handler."""

    def __init__(self, bundle: ModelBundle) -> None:
        self.bundle = bundle
        self.session_id: str = uuid.uuid4().hex[:12]
        self.last_active_at: float = time.monotonic()
        self.config = SimulationConfig()
        self.sim: EVSimulator = create_ml_simulator(
            bundle, config=self.config, session_id=self.session_id
        )
        self.playing: bool = True

    def _sync_ambient_config(self, ambient_temp_c: float) -> None:
        clamped_c = min(max(float(ambient_temp_c), -20.0), 55.0)
        existing = self.config.custom_overrides or CustomVehicleOverrides()
        self.config = self.config.model_copy(
            update={
                "environment": self.sim.environment.model_copy(),
                "custom_overrides": existing.model_copy(update={"ambient_temp_c": clamped_c}),
            }
        )

    def _rebuild_preserving_state(self, reset_faults: bool = False) -> None:
        faults = FaultFlags() if reset_faults else self.sim.battery.faults.model_copy()
        part_faults = {} if reset_faults else self.sim.parts_health.get_part_faults()
        existing = self.config.custom_overrides or CustomVehicleOverrides()
        synced_overrides = existing.model_copy(
            update={"ambient_temp_c": self.sim.environment.ambient_temp_c}
        )
        cfg = self.config.model_copy(
            update={
                "faults": faults,
                "custom_overrides": synced_overrides,
                "environment": self.sim.environment.model_copy(),
                "charging": self.sim.charging.config.model_copy(),
                "part_specs": self.sim.parts_health.get_specs(),
                "part_faults": part_faults,
            }
        )
        self.config = cfg
        self.sim.reset(config=cfg)

    def apply_command(self, message: dict[str, object]) -> dict[str, object] | None:
        self.last_active_at = time.monotonic()
        cmd_raw = (
            message.get("type")
            or message.get("cmd")
            or message.get("command")
            or message.get("action")
        )
        if not isinstance(cmd_raw, str):
            return None

        if cmd_raw == "play":
            self.playing = True
        elif cmd_raw == "pause":
            self.playing = False
        elif cmd_raw == "reset":
            self._rebuild_preserving_state(reset_faults=True)
        elif cmd_raw == "set_speed_mult":
            raw_val = message.get("speed_multiplier", message.get("multiplier", message.get("value")))
            if _is_num(raw_val):
                mult = float(raw_val)
                if mult in ALLOWED_SPEED_MULTIPLIERS:
                    self.config = self.config.model_copy(update={"speed_multiplier": mult})
                    self.sim.set_speed_multiplier(mult)
        elif cmd_raw == "set_drive_input":
            mode_val = message.get("mode")
            if isinstance(mode_val, str):
                drive_mode = VALID_MODES.get(mode_val)
                if drive_mode is not None:
                    self.config = self.config.model_copy(update={"mode": drive_mode})
                    self.sim.set_mode(drive_mode)
            throttle_val = message.get("throttle")
            brake_val = message.get("brake")
            grade_val = message.get("grade_pct")
            self.sim.set_manual_inputs(
                throttle=float(throttle_val) if _is_num(throttle_val) else None,
                brake=float(brake_val) if _is_num(brake_val) else None,
                grade_pct=float(grade_val) if _is_num(grade_val) else None,
            )
        elif cmd_raw == "set_charging":
            raw_cid = message.get("charger_id")
            charger_id = VALID_CHARGERS.get(raw_cid) if isinstance(raw_cid, str) else None
            raw_target_soc = message.get("target_soc_pct")
            raw_solar = message.get("solar_hours_discount")
            raw_home = message.get("home_tariff_inr_kwh")
            raw_dc = message.get("public_dc_tariff_inr_kwh")
            raw_active = message.get("active")
            raw_reset = bool(message.get("reset_session", False))
            raw_soc = message.get("soc_pct")

            if isinstance(raw_active, bool):
                next_mode: DriveMode = "charging" if raw_active else "route"
                self.config = self.config.model_copy(update={"mode": next_mode})
                self.sim.set_mode(next_mode)

            self.sim.set_charging_config(
                charger_id=charger_id,
                target_soc_pct=float(raw_target_soc) if _is_num(raw_target_soc) else None,
                solar_hours_discount=raw_solar if isinstance(raw_solar, bool) else None,
                home_tariff_inr_kwh=float(raw_home) if _is_num(raw_home) else None,
                public_dc_tariff_inr_kwh=float(raw_dc) if _is_num(raw_dc) else None,
                reset_session=raw_reset,
                soc_pct=float(raw_soc) if _is_num(raw_soc) else None,
            )
            self.config = self.config.model_copy(
                update={"charging": self.sim.charging.config.model_copy()}
            )
        elif cmd_raw == "set_regen":
            raw_regen = message.get("regen_level", message.get("level", message.get("value")))
            if isinstance(raw_regen, int) and not isinstance(raw_regen, bool):
                regen_lv = VALID_REGEN_LEVELS.get(raw_regen)
                if regen_lv is not None:
                    self.config = self.config.model_copy(update={"regen_level": regen_lv})
                    self.sim.set_manual_inputs(regen_level=regen_lv)
        elif cmd_raw == "set_preset":
            raw_preset = message.get("profile_id", message.get("preset", message.get("preset_id")))
            if isinstance(raw_preset, str):
                preset_id = VALID_PRESETS.get(raw_preset)
                if preset_id is not None:
                    self.config = self.config.model_copy(update={"profile_id": preset_id})
                    self._rebuild_preserving_state(reset_faults=False)
        elif cmd_raw == "set_route":
            raw_route = message.get("route_id", message.get("route"))
            if isinstance(raw_route, str):
                route_id = VALID_ROUTES.get(raw_route)
                if route_id is not None:
                    self.config = self.config.model_copy(update={"route_id": route_id})
                    self.sim.set_route(route_id)
        elif cmd_raw == "set_ambient":
            raw_temp = message.get("ambient_temp_c", message.get("value"))
            if _is_num(raw_temp):
                clamped_c = min(max(float(raw_temp), -20.0), 55.0)
                self.sim.set_ambient_temp_c(clamped_c)
                self._sync_ambient_config(clamped_c)
        elif cmd_raw == "set_environment":
            raw_amb = message.get("ambient_temp_c")
            raw_hum = message.get("humidity_pct")
            raw_wind = message.get("wind_speed_kmh")
            raw_hdg = message.get("wind_heading_deg")
            raw_surf = message.get("road_surface")
            raw_precip = message.get("precipitation_mmh")
            raw_alt = message.get("altitude_m")
            raw_setpt = message.get("hvac_setpoint_c")
            raw_solar = message.get("solar_load_wm2", message.get("solar_load_w_m2"))
            raw_hvac = message.get("hvac_mode")

            surf_id = SURFACE_ALIASES.get(raw_surf) if isinstance(raw_surf, str) else None
            hvac_id = VALID_HVAC_MODES.get(raw_hvac) if isinstance(raw_hvac, str) else None
            amb_val = float(raw_amb) if _is_num(raw_amb) else None

            self.sim.set_environment(
                ambient_temp_c=amb_val,
                humidity_pct=float(raw_hum) if _is_num(raw_hum) else None,
                wind_speed_kmh=float(raw_wind) if _is_num(raw_wind) else None,
                wind_heading_deg=float(raw_hdg) if _is_num(raw_hdg) else None,
                road_surface=surf_id,
                precipitation_mmh=float(raw_precip) if _is_num(raw_precip) else None,
                altitude_m=float(raw_alt) if _is_num(raw_alt) else None,
                hvac_setpoint_c=float(raw_setpt) if _is_num(raw_setpt) else None,
                solar_load_wm2=float(raw_solar) if _is_num(raw_solar) else None,
                hvac_mode=hvac_id,
            )
            self._sync_ambient_config(self.sim.environment.ambient_temp_c)
        elif cmd_raw == "apply_env_preset":
            raw_pid = message.get("preset_id", message.get("preset"))
            if isinstance(raw_pid, str):
                env_preset = VALID_ENV_PRESETS.get(raw_pid)
                if env_preset is not None:
                    self.sim.apply_env_preset(env_preset)
                    self._sync_ambient_config(self.sim.environment.ambient_temp_c)
        elif cmd_raw == "swap_part_spec":
            raw_part = message.get("part_id")
            raw_spec = message.get("spec_id")
            if isinstance(raw_part, str) and isinstance(raw_spec, str):
                for valid_part in PART_DEF_MAP:
                    if valid_part == raw_part:
                        typed_part: PartId = valid_part
                        if self.sim.swap_part_spec(typed_part, raw_spec):
                            self.config = self.config.model_copy(
                                update={"part_specs": self.sim.parts_health.get_specs()}
                            )
                        break
        elif cmd_raw in ("trigger_part_fault", "toggle_part_fault"):
            raw_part = message.get("part_id")
            if isinstance(raw_part, str):
                for valid_part in PART_DEF_MAP:
                    if valid_part == raw_part:
                        typed_pid: PartId = valid_part
                        explicit = message.get("enabled")
                        cur_state = self.sim.parts_health.get_part_faults()[typed_pid]
                        next_val = bool(explicit) if isinstance(explicit, bool) else not cur_state
                        self.sim.set_part_fault(typed_pid, next_val)
                        self.config = self.config.model_copy(
                            update={"part_faults": self.sim.parts_health.get_part_faults()}
                        )
                        break
        elif cmd_raw == "repair_part":
            raw_part = message.get("part_id")
            if isinstance(raw_part, str):
                for valid_part in PART_DEF_MAP:
                    if valid_part == raw_part:
                        self.sim.repair_part(valid_part)
                        self.config = self.config.model_copy(
                            update={"part_faults": self.sim.parts_health.get_part_faults()}
                        )
                        break
        elif cmd_raw == "repair_all_parts":
            self.sim.repair_all_parts()
            self.config = self.config.model_copy(
                update={"faults": FaultFlags(), "part_faults": self.sim.parts_health.get_part_faults()}
            )
        elif cmd_raw == "toggle_fault":
            fault_name = message.get("fault", message.get("name"))
            if fault_name in ("coolant_pump_failure", "hot_cell_mod04", "aggressive_thermal_load"):
                faults = self.sim.battery.faults.model_copy()
                explicit = message.get("enabled")
                next_val = bool(explicit) if isinstance(explicit, bool) else not bool(getattr(faults, fault_name))
                setattr(faults, fault_name, next_val)
                self.sim.set_faults(faults)
        elif cmd_raw == "inspect_part":
            raw_part = message.get("part_id")
            if isinstance(raw_part, str):
                for valid_part in PART_DEF_MAP:
                    if valid_part == raw_part:
                        result = self.sim.parts_health.inspect_part(
                            valid_part, self.sim.battery.max_temp_c
                        )
                        return {
                            "type": "part_inspection_result",
                            "session_id": self.session_id,
                            **result,
                        }
        elif cmd_raw == "update_custom_params":
            raw_params = message.get("params", message)
            if isinstance(raw_params, dict):
                filtered = {
                    k: v
                    for k, v in raw_params.items()
                    if k in CustomVehicleOverrides.model_fields
                }
                try:
                    existing = self.config.custom_overrides or CustomVehicleOverrides()
                    merged = existing.model_copy(update=filtered)
                    validated = CustomVehicleOverrides.model_validate(merged.model_dump())
                    if "ambient_temp_c" in filtered and validated.ambient_temp_c is not None:
                        self.sim.set_ambient_temp_c(validated.ambient_temp_c)
                    self.config = self.config.model_copy(
                        update={"profile_id": "custom", "custom_overrides": validated}
                    )
                    self._rebuild_preserving_state(reset_faults=False)
                except ValidationError:
                    return None
        return None


def _build_environment_response(sim: EVSimulator) -> EnvironmentResponse:
    env_dict = sim._serialize_environment()
    return EnvironmentResponse.model_validate(
        {
            **env_dict,
            "road_surfaces": [
                {
                    "id": surf.id,
                    "label": surf.label,
                    "friction_mu": surf.friction_mu,
                    "rolling_mult": surf.rolling_mult,
                    "roughness_index": surf.roughness_index,
                }
                for surf in ROAD_SURFACES.values()
            ],
            "hvac_modes": [
                {"id": "off", "label": "OFF"},
                {"id": "eco", "label": "ECO"},
                {"id": "comfort", "label": "COMFORT"},
                {"id": "defrost", "label": "MAX DEFROST"},
            ],
            "bounds": {
                "ambient_temp_c": [-20.0, 55.0],
                "humidity_pct": [5.0, 100.0],
                "wind_speed_kmh": [-60.0, 90.0],
                "wind_heading_deg": [0.0, 360.0],
                "precipitation_mmh": [0.0, 150.0],
                "altitude_m": [0.0, 5000.0],
                "hvac_setpoint_c": [16.0, 28.0],
                "solar_load_wm2": [0.0, 1200.0],
            },
        }
    )


@app.get("/api/health")
def get_health() -> dict[str, object]:
    bundle = getattr(app.state, "model_bundle", None)
    return {
        "status": "ok",
        "models_loaded": bundle is not None,
        "telemetry_hz": 20,
    }


@app.get("/api/health/vehicle", response_model=VehicleHealthResponse)
def get_vehicle_health(
    request: Request,
    session_id: str | None = Query(default=None),
) -> VehicleHealthResponse:
    sim = _resolve_active_sim(request, session_id)
    parts = sim.parts_health.serialize_parts(sim.battery.max_temp_c)
    groups: dict[SubsystemGroup, list[float]] = {
        "Energy Storage": [],
        "Power Electronics": [],
        "Drivetrain & Thermal": [],
        "Chassis & Friction": [],
    }
    for p in parts:
        sub = p["subsystem"]
        if isinstance(sub, str) and sub in groups:
            groups[sub].append(float(p["health_pct"]))  # type: ignore[arg-type]
    subsystem_scores = {
        k: round(sum(vals) / max(len(vals), 1), 2) for k, vals in groups.items()
    }
    return VehicleHealthResponse(
        vehicle_health_score=sim.parts_health.compute_vehicle_health_score(),
        active_dtc_alerts=sim.parts_health.collect_active_dtc_alerts(
            sim.battery.faults, sim.battery.max_temp_c
        ),
        subsystem_scores=subsystem_scores,
        part_count=len(parts),
        timestamp_s=round(sim.elapsed_s, 3),
    )


@app.get("/api/health/parts", response_model=PartsHealthListResponse)
def get_all_parts_health(
    request: Request,
    session_id: str | None = Query(default=None),
) -> PartsHealthListResponse:
    sim = _resolve_active_sim(request, session_id)
    return PartsHealthListResponse.model_validate(
        {
            "vehicle_health_score": sim.parts_health.compute_vehicle_health_score(),
            "parts": sim.parts_health.serialize_parts(sim.battery.max_temp_c),
        }
    )


@app.get("/api/health/all-parts", response_model=AllPartsHealthListResponse)
def get_all_24_parts_health(
    request: Request,
    session_id: str | None = Query(default=None),
) -> AllPartsHealthListResponse:
    sim = _resolve_active_sim(request, session_id)
    all_parts = sim.parts_health.serialize_all_parts(sim.battery.max_temp_c)
    return AllPartsHealthListResponse.model_validate(
        {
            "vehicle_health_score": sim.parts_health.compute_vehicle_health_score(),
            "total_parts": len(all_parts),
            "parts": all_parts,
        }
    )


@app.get("/api/health/parts/{part_id}", response_model=PartDetailResponse)
def get_single_part_health(
    part_id: str,
    request: Request,
    session_id: str | None = Query(default=None),
) -> PartDetailResponse:
    typed_pid = _resolve_part_id(part_id)
    sim = _resolve_active_sim(request, session_id)
    return PartDetailResponse.model_validate(
        sim.parts_health.serialize_part_detail(typed_pid, sim.battery.max_temp_c)
    )


@app.post("/api/health/parts/{part_id}/inspect", response_model=PartInspectResponse)
def inspect_single_part(
    part_id: str,
    request: Request,
    session_id: str | None = Query(default=None),
) -> PartInspectResponse:
    typed_pid = _resolve_part_id(part_id)
    sim = _resolve_active_sim(request, session_id)
    return PartInspectResponse.model_validate(
        sim.parts_health.inspect_part(typed_pid, sim.battery.max_temp_c)
    )


@app.get("/api/presets")
def get_presets() -> dict[str, object]:
    presets = [
        {
            "id": p.id,
            "label": p.label,
            "pack_capacity_kwh": round(p.pack_capacity_kwh, 2),
            "nominal_voltage_v": p.nominal_voltage_v,
            "mass_kg": p.mass_kg,
            "drag_coefficient": p.drag_coefficient,
            "frontal_area_m2": p.frontal_area_m2,
            "peak_power_kw": round(p.peak_power_w / 1000.0, 1),
            "peak_torque_nm": p.peak_torque_nm,
            "ambient_temp_c": round(p.ambient_temp_c, 1),
            "visual_architecture": p.visual_architecture.model_dump(mode="json"),
        }
        for p in VEHICLE_PRESETS.values()
    ]
    return {
        "presets": presets,
        "custom_bounds": {
            "mass_kg": [600.0, 4500.0],
            "drag_coefficient": [0.15, 0.65],
            "frontal_area_m2": [1.2, 4.5],
            "pack_capacity_kwh": [10.0, 200.0],
            "nominal_voltage_v": [150.0, 900.0],
            "peak_power_kw": [25.0, 500.0],
            "peak_torque_nm": [80.0, 1200.0],
            "ambient_temp_c": [-20.0, 55.0],
            "initial_soc_pct": [5.0, 100.0],
        },
    }


@lru_cache(maxsize=1)
def _cached_routes_payload() -> dict[str, object]:
    routes_out: list[dict[str, object]] = []
    for entry in ROUTE_CATALOG:
        pts = _build_route_points(
            entry.id,
            entry.length_m,
            entry.step_m,
            entry.speed_time_scale,
            base_elevation_m=entry.base_elevation_m,
        )
        elevs = [p["elevation_m"] for p in pts]
        grades = [abs(p["grade_pct"]) for p in pts]
        speeds = [p["target_speed_kmh"] for p in pts]
        gain_m = sum(
            max(0.0, pts[idx]["elevation_m"] - pts[idx - 1]["elevation_m"])
            for idx in range(1, len(pts))
        )
        routes_out.append(
            {
                "id": entry.id,
                "label": entry.label,
                "short_label": entry.short_label,
                "region": entry.region,
                "description": entry.description,
                "one_liner": entry.one_liner,
                "length_m": entry.length_m,
                "min_elevation_m": round(min(elevs), 1),
                "max_elevation_m": round(max(elevs), 1),
                "elevation_gain_m": round(gain_m, 1),
                "peak_grade_pct": round(max(grades), 1),
                "avg_speed_kmh": round(sum(speeds) / max(len(speeds), 1), 1),
                "points": pts,
            }
        )
    return {"routes": routes_out}


@app.get("/api/routes")
def get_routes() -> dict[str, object]:
    return copy.deepcopy(_cached_routes_payload())


def _apply_env_update_to_sim(sim: EVSimulator, payload: EnvironmentUpdateRequest) -> None:
    if payload.preset_id is not None:
        sim.apply_env_preset(payload.preset_id)
    sim.set_environment(
        ambient_temp_c=payload.ambient_temp_c,
        humidity_pct=payload.humidity_pct,
        wind_speed_kmh=payload.wind_speed_kmh,
        wind_heading_deg=payload.wind_heading_deg,
        road_surface=payload.road_surface,
        precipitation_mmh=payload.precipitation_mmh,
        altitude_m=payload.altitude_m,
        hvac_setpoint_c=payload.hvac_setpoint_c,
        solar_load_wm2=payload.solar_load_wm2,
        hvac_mode=payload.hvac_mode,
    )


@app.get("/api/environment", response_model=EnvironmentResponse)
def get_environment(
    request: Request,
    session_id: str | None = Query(default=None),
) -> EnvironmentResponse:
    sim = _resolve_active_sim(request, session_id)
    return _build_environment_response(sim)


@app.put("/api/environment", response_model=EnvironmentResponse)
def update_environment(
    payload: EnvironmentUpdateRequest,
    request: Request,
    session_id: str | None = Query(default=None),
) -> EnvironmentResponse:
    rest_sim = _get_rest_simulator(request.app)
    _apply_env_update_to_sim(rest_sim, payload)
    for session in list(_get_ws_sessions(request.app)):
        _apply_env_update_to_sim(session.sim, payload)
        session._sync_ambient_config(session.sim.environment.ambient_temp_c)
    active_sim = _resolve_active_sim(request, session_id)
    return _build_environment_response(active_sim)


@app.get("/api/environment/presets", response_model=EnvironmentPresetsResponse)
def get_environment_presets() -> EnvironmentPresetsResponse:
    return EnvironmentPresetsResponse(
        presets=[
            {
                "id": p.id,
                "label": p.label,
                "description": p.description,
                "config": p.config.model_dump(),
            }
            for p in ENVIRONMENT_PRESETS.values()
        ]
    )


def _build_charging_response(sim: EVSimulator) -> ChargingProfilesResponse:
    obc_eff = sim.parts_health._eff_pct["obc_charger"] / 100.0
    return ChargingProfilesResponse.model_validate(
        {
            "profiles": [
                {
                    "id": p.id,
                    "label": p.label,
                    "supply_type": p.supply_type,
                    "max_power_kw": p.max_power_kw,
                    "base_tariff_inr_kwh": p.base_tariff_inr_kwh,
                    "gst_pct": p.gst_pct,
                    "one_liner": p.one_liner,
                }
                for p in CHARGER_PROFILES.values()
            ],
            "vehicle_obc_kw": round(sim.profile.obc_power_kw, 1),
            "vehicle_dc_port_kw": round(sim.profile.dc_charge_power_kw, 1),
            "current": sim._serialize_charging(),
            "cc_cv_curve": build_cc_cv_curve_preview(
                profile=sim.profile,
                config=sim.charging.config,
                obc_eff=obc_eff,
            ),
        }
    )


def _apply_charging_update_to_sim(
    sim: EVSimulator, payload: ChargingConfigUpdateRequest
) -> None:
    if payload.active is not None:
        sim.set_mode("charging" if payload.active else "route")
    sim.set_charging_config(
        charger_id=payload.charger_id,
        target_soc_pct=payload.target_soc_pct,
        solar_hours_discount=payload.solar_hours_discount,
        home_tariff_inr_kwh=payload.home_tariff_inr_kwh,
        public_dc_tariff_inr_kwh=payload.public_dc_tariff_inr_kwh,
        reset_session=payload.reset_session,
        soc_pct=payload.soc_pct,
    )


@app.get("/api/charging/profiles", response_model=ChargingProfilesResponse)
def get_charging_profiles(
    request: Request,
    session_id: str | None = Query(default=None),
) -> ChargingProfilesResponse:
    sim = _resolve_active_sim(request, session_id)
    return _build_charging_response(sim)


@app.put("/api/charging/config", response_model=ChargingProfilesResponse)
def update_charging_config(
    payload: ChargingConfigUpdateRequest,
    request: Request,
    session_id: str | None = Query(default=None),
) -> ChargingProfilesResponse:
    rest_sim = _get_rest_simulator(request.app)
    _apply_charging_update_to_sim(rest_sim, payload)
    for session in list(_get_ws_sessions(request.app)):
        _apply_charging_update_to_sim(session.sim, payload)
        session.config = session.config.model_copy(
            update={
                "mode": session.sim.mode,
                "charging": session.sim.charging.config.model_copy(),
            }
        )
    active_sim = _resolve_active_sim(request, session_id)
    return _build_charging_response(active_sim)


@app.post("/api/economics/tco", response_model=TcoCalculationResponse)
def post_economics_tco(payload: TcoCalculationRequest) -> TcoCalculationResponse:
    return calculate_ev_tco_and_aging(payload)


@app.get("/api/design/catalog", response_model=DesignCatalogResponse)
def get_design_catalog() -> DesignCatalogResponse:
    return DesignCatalogResponse.model_validate({"parts": PartDesignCatalog.list_catalog()})


@app.post("/api/design/apply", response_model=DesignApplyResponse)
def apply_design(payload: DesignApplyRequest) -> DesignApplyResponse:
    sim = _get_rest_simulator(app)
    if payload.preset_id is not None:
        cfg = SimulationConfig(
            profile_id=payload.preset_id,
            environment=sim.environment.model_copy(),
            part_specs=sim.parts_health.get_specs(),
        )
        sim.reset(cfg)
    for pid, spec_id in payload.part_specs.items():
        if not sim.swap_part_spec(pid, spec_id):
            raise HTTPException(status_code=400, detail=f"Invalid spec {spec_id} for {pid}")
        for session in list(_get_ws_sessions(app)):
            if session.sim.swap_part_spec(pid, spec_id):
                session.config = session.config.model_copy(
                    update={"part_specs": session.sim.parts_health.get_specs()}
                )

    mods = sim.parts_health.get_modifiers(sim.environment)
    return DesignApplyResponse.model_validate(
        {
            "status": "applied",
            "applied_specs": sim.parts_health.get_specs(),
            "mass_delta_kg": mods.mass_delta_kg,
            "vehicle_health_score": sim.parts_health.compute_vehicle_health_score(),
            "parts": sim.parts_health.serialize_parts(sim.battery.max_temp_c),
        }
    )


@app.get("/api/model-metrics")
def get_model_metrics() -> dict[str, object]:
    try:
        bundle = _load_bundle_for_app(app)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail="ML artifacts not trained") from exc
    return bundle.cv_metrics


@app.websocket("/ws/telemetry")
async def websocket_telemetry(websocket: WebSocket) -> None:
    await websocket.accept()
    bundle = _load_bundle_for_app(app)
    session = WebSocketSimulationSession(bundle)
    ws_sessions = _get_ws_sessions(app)
    ws_sessions.add(session)
    send_lock = asyncio.Lock()

    async def receive_commands() -> None:
        while True:
            raw_text = await websocket.receive_text()
            try:
                decoded = json.loads(raw_text)
            except json.JSONDecodeError:
                continue
            if isinstance(decoded, dict):
                response = session.apply_command(decoded)
                if response is not None:
                    try:
                        async with send_lock:
                            await websocket.send_json(response)
                    except (WebSocketDisconnect, RuntimeError, ConnectionResetError, OSError):
                        break

    async def send_telemetry() -> None:
        last_tick = time.perf_counter()
        next_tick = last_tick + FIXED_DT_S
        while websocket.client_state == WebSocketState.CONNECTED:
            now = time.perf_counter()
            wall_dt = min(max(now - last_tick, 0.0), 0.25)
            last_tick = now

            if session.playing:
                session.last_active_at = time.monotonic()
                payload = session.sim.advance_wall_time(wall_dt if wall_dt > 0.0 else FIXED_DT_S)
            else:
                payload = session.sim.to_telemetry_dict()

            try:
                async with send_lock:
                    await websocket.send_json(payload)
            except (WebSocketDisconnect, RuntimeError, ConnectionResetError, OSError):
                break

            after_send = time.perf_counter()
            sleep_s = next_tick - after_send
            if sleep_s <= 0.0:
                next_tick = after_send + FIXED_DT_S
                await anyio.sleep(FIXED_DT_S)
            else:
                next_tick += FIXED_DT_S
                await anyio.sleep(sleep_s)

    try:
        async with anyio.create_task_group() as tg:
            async def run_receiver() -> None:
                try:
                    await receive_commands()
                except (WebSocketDisconnect, RuntimeError, ConnectionResetError, OSError):
                    pass
                finally:
                    tg.cancel_scope.cancel()

            async def run_sender() -> None:
                try:
                    await send_telemetry()
                except (WebSocketDisconnect, RuntimeError, ConnectionResetError, OSError):
                    pass
                finally:
                    tg.cancel_scope.cancel()

            tg.start_soon(run_receiver)
            tg.start_soon(run_sender)
    finally:
        ws_sessions.discard(session)
