import asyncio
import copy
from dataclasses import dataclass, field
from functools import lru_cache
import json

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import AliasChoices, BaseModel, ConfigDict, Field

from app.design.compare import (
    DesignCompareRequest,
    DesignCompareResponse,
    compare_ev_builds,
)
from app.design.parts_catalog import DesignPartId, get_catalog_payload
from app.design.prototypes import (
    BodyProportions,
    BodyStyle,
    VehicleVisualArchitecture,
    get_prototype,
    list_prototypes_payload,
)
from app.design.validator import (
    BomSummary,
    DesignValidationResult,
    TestBenchResult,
    VehicleDesignSpecs,
    build_simulation_config_from_design,
    normalize_selected_parts,
    run_design_test_bench,
    validate_design_build,
)
from app.ml.inference import ModelBundle, create_ml_simulator
from app.physics.simulator import EVSimulator

router = APIRouter(tags=["design-v2"])


@dataclass
class DesignV2State:
    """Active 24-part Indian EV Design Studio configuration attached to FastAPI app.state."""

    prototype_id: str | None = "tata_nexon_ev_45"
    body_style: BodyStyle | None = "compact_suv"
    selected_parts: dict[DesignPartId, str] = field(default_factory=dict)


class DesignV2BuildRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selected_parts: dict[str, str] = Field(
        default_factory=dict,
        validation_alias=AliasChoices("selected_parts", "part_specs", "parts"),
    )
    prototype_id: str | None = None
    body_style: BodyStyle | None = None


class DesignV2ApplyRequest(DesignV2BuildRequest):
    auto_fix: bool = False


class DesignV2TestBenchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selected_parts: dict[str, str] | None = Field(
        default=None,
        validation_alias=AliasChoices("selected_parts", "part_specs", "parts"),
    )
    prototype_id: str | None = None
    body_style: BodyStyle | None = None


class DesignV2LoadResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    prototype_id: str
    name: str
    manufacturer: str
    platform: str
    selected_parts: dict[str, str]
    bom: BomSummary
    validation: DesignValidationResult
    vehicle_specs: VehicleDesignSpecs
    proportions: BodyProportions
    visual_architecture: VehicleVisualArchitecture
    simulator_profile: dict[str, object]
    applied_legacy_specs: dict[str, str]


class DesignV2ApplyResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    prototype_id: str | None
    selected_parts: dict[str, str]
    bom: BomSummary
    validation: DesignValidationResult
    vehicle_specs: VehicleDesignSpecs
    proportions: BodyProportions
    visual_architecture: VehicleVisualArchitecture
    simulator_profile: dict[str, object]
    applied_legacy_specs: dict[str, str]


def _get_bundle(app_obj: object) -> ModelBundle:
    state = getattr(app_obj, "state")
    bundle = getattr(state, "model_bundle", None)
    if bundle is None:
        bundle = ModelBundle()
        state.model_bundle = bundle
    return bundle


def _get_rest_sim(app_obj: object) -> EVSimulator:
    state = getattr(app_obj, "state")
    sim = getattr(state, "rest_sim", None)
    if sim is None:
        sim = create_ml_simulator(_get_bundle(app_obj))
        state.rest_sim = sim
    return sim


def _get_ws_sessions(app_obj: object) -> set[object]:
    state = getattr(app_obj, "state")
    sessions = getattr(state, "ws_sessions", None)
    if sessions is None:
        sessions = set()
        state.ws_sessions = sessions
    return sessions


def _get_design_sockets(app_obj: object) -> set[WebSocket]:
    state = getattr(app_obj, "state")
    sockets = getattr(state, "design_v2_sockets", None)
    if sockets is None:
        sockets = set()
        state.design_v2_sockets = sockets
    return sockets


def _get_design_state(app_obj: object) -> DesignV2State:
    state = getattr(app_obj, "state")
    design_state = getattr(state, "design_v2_state", None)
    if design_state is None:
        default_proto = get_prototype("tata_nexon_ev_45")
        assert default_proto is not None
        design_state = DesignV2State(
            prototype_id=default_proto.prototype_id,
            body_style=default_proto.proportions.body_style,
            selected_parts=dict(default_proto.selected_parts),
        )
        state.design_v2_state = design_state
    return design_state


def _serialize_sim_profile(sim: EVSimulator) -> dict[str, object]:
    p = sim.profile
    return {
        "profile_id": p.id,
        "mass_kg": round(p.mass_kg, 1),
        "drag_coefficient": round(p.drag_coefficient, 3),
        "frontal_area_m2": round(p.frontal_area_m2, 2),
        "wheel_radius_m": round(p.wheel_radius_m, 3),
        "pack_capacity_kwh": round(p.pack_capacity_kwh, 2),
        "nominal_voltage_v": round(p.nominal_voltage_v, 1),
        "battery_chemistry": p.battery_chemistry,
        "peak_power_kw": round(p.peak_power_w / 1000.0, 1),
        "peak_torque_nm": round(p.peak_torque_nm, 1),
        "soc_pct": round(sim.battery.soc * 100.0, 2),
        "visual_architecture": p.visual_architecture.model_dump(mode="json"),
    }


def _apply_build_to_simulators(
    app_obj: object,
    selected_parts: dict[str, str],
    prototype_id: str | None,
    body_style: BodyStyle | None,
    *,
    auto_fix: bool = False,
) -> tuple[
    DesignV2State,
    DesignValidationResult,
    EVSimulator,
]:
    normalized = normalize_selected_parts(selected_parts, prototype_id=prototype_id)
    if auto_fix:
        pre_val = validate_design_build(
            normalized, prototype_id=prototype_id, body_style=body_style
        )
        if pre_val.auto_fix_patch:
            merged = {**normalized, **pre_val.auto_fix_patch}
            normalized = normalize_selected_parts(merged, prototype_id=prototype_id)

    validation = validate_design_build(
        normalized, prototype_id=prototype_id, body_style=body_style
    )
    rest_sim = _get_rest_sim(app_obj)

    cfg, _, _, _ = build_simulation_config_from_design(
        normalized,
        prototype_id=prototype_id,
        body_style=body_style,
        environment=rest_sim.environment.model_copy(),
    )
    rest_cfg = cfg.model_copy(
        update={
            "route_id": rest_sim.route_id,
            "mode": rest_sim.mode,
            "speed_multiplier": rest_sim.speed_multiplier,
            "regen_level": rest_sim.manual_inputs.regen_level,
            "charging": rest_sim.charging.config.model_copy(),
        }
    )
    rest_sim.reset(rest_cfg)

    for session in list(_get_ws_sessions(app_obj)):
        session_sim = getattr(session, "sim", None)
        session_cfg = getattr(session, "config", None)
        if session_sim is not None and session_cfg is not None:
            session_env = session_sim.environment.model_copy()
            session_overrides = (
                rest_cfg.custom_overrides.model_copy(
                    update={"ambient_temp_c": session_env.ambient_temp_c}
                )
                if rest_cfg.custom_overrides is not None
                else None
            )
            updated_cfg = session_cfg.model_copy(
                update={
                    "profile_id": "custom",
                    "custom_overrides": session_overrides,
                    "part_specs": rest_cfg.part_specs,
                    "design_part_specs": rest_cfg.design_part_specs,
                    "environment": session_env,
                    "charging": session_sim.charging.config.model_copy(),
                    "extra_powertrain_eff_delta": rest_cfg.extra_powertrain_eff_delta,
                    "apply_legacy_mass_deltas": rest_cfg.apply_legacy_mass_deltas,
                    "design_cooling_mult": rest_cfg.design_cooling_mult,
                }
            )
            setattr(session, "config", updated_cfg)
            session_sim.reset(updated_cfg)

    design_state = _get_design_state(app_obj)
    design_state.prototype_id = prototype_id
    design_state.body_style = validation.proportions.body_style
    design_state.selected_parts = dict(normalized)

    return design_state, validation, rest_sim


def _build_design_state_payload(
    *,
    design_state: DesignV2State,
    validation: DesignValidationResult,
    sim: EVSimulator,
    event_type: str | None = None,
) -> dict[str, object]:
    payload: dict[str, object] = {
        "prototype_id": design_state.prototype_id,
        "selected_parts": dict(design_state.selected_parts),
        "bom": validation.bom.model_dump(mode="json"),
        "validation": validation.model_dump(mode="json"),
        "vehicle_specs": validation.vehicle_specs.model_dump(mode="json"),
        "proportions": validation.proportions.model_dump(mode="json"),
        "visual_architecture": validation.proportions.to_visual_architecture().model_dump(
            mode="json"
        ),
        "simulator_profile": _serialize_sim_profile(sim),
        "applied_legacy_specs": {k: v for k, v in sim.parts_health.get_specs().items()},
    }
    if event_type is not None:
        payload["type"] = event_type
    return payload


async def _broadcast_design_state(
    app_obj: object,
    *,
    event_type: str,
    design_state: DesignV2State,
    validation: DesignValidationResult,
    sim: EVSimulator,
) -> None:
    sockets = list(_get_design_sockets(app_obj))
    if not sockets:
        return
    message = _build_design_state_payload(
        design_state=design_state,
        validation=validation,
        sim=sim,
        event_type=event_type,
    )
    stale: list[WebSocket] = []
    for ws in sockets:
        try:
            await ws.send_json(message)
        except (WebSocketDisconnect, RuntimeError, ConnectionResetError, OSError):
            stale.append(ws)
    socket_set = _get_design_sockets(app_obj)
    for ws in stale:
        socket_set.discard(ws)


@lru_cache(maxsize=1)
def _cached_design_v2_catalog() -> dict[str, object]:
    return get_catalog_payload()


@lru_cache(maxsize=1)
def _cached_design_v2_prototypes() -> dict[str, object]:
    prototypes = list_prototypes_payload()
    return {
        "total_prototypes": len(prototypes),
        "prototypes": prototypes,
    }


@router.get("/api/design/v2/catalog")
def get_design_v2_catalog() -> dict[str, object]:
    """Return all 6 beginner-friendly categories and 24 Indian EV parts with metadata."""
    return copy.deepcopy(_cached_design_v2_catalog())


@router.get("/api/design/v2/prototypes")
def get_design_v2_prototypes() -> dict[str, object]:
    """Return all 5 built-in Tata, Maruti Suzuki, and Custom Indian EV prototypes."""
    return copy.deepcopy(_cached_design_v2_prototypes())


@router.get("/api/design/v2/state")
def get_design_v2_state(request: Request) -> dict[str, object]:
    """Return current active 24-part Design Studio state, BOM, and simulator profile."""
    design_state = _get_design_state(request.app)
    rest_sim = _get_rest_sim(request.app)
    validation = validate_design_build(
        design_state.selected_parts,
        prototype_id=design_state.prototype_id,
        body_style=design_state.body_style,
    )
    return _build_design_state_payload(
        design_state=design_state,
        validation=validation,
        sim=rest_sim,
    )


@router.post("/api/design/v2/prototypes/{prototype_id}/load", response_model=DesignV2LoadResponse)
async def load_design_v2_prototype(
    prototype_id: str, request: Request
) -> DesignV2LoadResponse:
    """Load a full 24-part Tata/Maruti/Starter prototype into the active simulator and push over WebSocket."""
    proto = get_prototype(prototype_id)
    if proto is None:
        raise HTTPException(status_code=404, detail=f"Unknown prototype_id: {prototype_id}")

    design_state, validation, rest_sim = _apply_build_to_simulators(
        request.app,
        dict(proto.selected_parts),
        proto.prototype_id,
        proto.proportions.body_style,
    )
    await _broadcast_design_state(
        request.app,
        event_type="prototype_loaded",
        design_state=design_state,
        validation=validation,
        sim=rest_sim,
    )
    return DesignV2LoadResponse(
        status="loaded",
        prototype_id=proto.prototype_id,
        name=proto.name,
        manufacturer=proto.manufacturer,
        platform=proto.platform,
        selected_parts=dict(design_state.selected_parts),
        bom=validation.bom,
        validation=validation,
        vehicle_specs=validation.vehicle_specs,
        proportions=validation.proportions,
        visual_architecture=validation.proportions.to_visual_architecture(),
        simulator_profile=_serialize_sim_profile(rest_sim),
        applied_legacy_specs={k: v for k, v in rest_sim.parts_health.get_specs().items()},
    )


def _resolve_req_proto_id(
    payload_proto_id: str | None,
    state_proto_id: str | None,
    *,
    proto_explicit: bool,
) -> str | None:
    if payload_proto_id == "custom":
        return None
    if proto_explicit:
        return payload_proto_id
    return state_proto_id


@router.post("/api/design/v2/validate", response_model=DesignValidationResult)
def validate_design_v2(payload: DesignV2BuildRequest, request: Request) -> DesignValidationResult:
    """Validate a 24-part build, returning BOM counts, warnings, tips, and auto_fix_patch."""
    design_state = _get_design_state(request.app)
    proto_id = _resolve_req_proto_id(
        payload.prototype_id,
        design_state.prototype_id,
        proto_explicit="prototype_id" in payload.model_fields_set,
    )
    body_style = payload.body_style if payload.body_style is not None else design_state.body_style
    return validate_design_build(
        payload.selected_parts,
        prototype_id=proto_id,
        body_style=body_style,
    )


@router.post("/api/design/v2/apply", response_model=DesignV2ApplyResponse)
async def apply_design_v2(
    payload: DesignV2ApplyRequest, request: Request
) -> DesignV2ApplyResponse:
    """Apply a 24-part Design Studio build directly into the live physics simulator."""
    design_state = _get_design_state(request.app)
    proto_id = _resolve_req_proto_id(
        payload.prototype_id,
        design_state.prototype_id,
        proto_explicit="prototype_id" in payload.model_fields_set,
    )
    body_style = payload.body_style if payload.body_style is not None else design_state.body_style
    parts_input = (
        payload.selected_parts
        if "selected_parts" in payload.model_fields_set
        else dict(design_state.selected_parts)
    )

    updated_state, validation, rest_sim = _apply_build_to_simulators(
        request.app,
        parts_input,
        proto_id,
        body_style,
        auto_fix=payload.auto_fix,
    )
    await _broadcast_design_state(
        request.app,
        event_type="design_applied",
        design_state=updated_state,
        validation=validation,
        sim=rest_sim,
    )
    return DesignV2ApplyResponse(
        status="applied",
        prototype_id=updated_state.prototype_id,
        selected_parts=dict(updated_state.selected_parts),
        bom=validation.bom,
        validation=validation,
        vehicle_specs=validation.vehicle_specs,
        proportions=validation.proportions,
        visual_architecture=validation.proportions.to_visual_architecture(),
        simulator_profile=_serialize_sim_profile(rest_sim),
        applied_legacy_specs={k: v for k, v in rest_sim.parts_health.get_specs().items()},
    )


@router.post("/api/design/v2/test-bench", response_model=TestBenchResult)
def run_design_v2_test_bench(
    payload: DesignV2TestBenchRequest, request: Request
) -> TestBenchResult:
    """Run the fast headless 4-benchmark Indian EV test suite and compare against baseline."""
    design_state = _get_design_state(request.app)
    proto_explicit = "prototype_id" in payload.model_fields_set
    if payload.prototype_id == "custom" or (proto_explicit and payload.prototype_id is None):
        proto = None
        proto_id = None
    elif payload.prototype_id is not None:
        proto = get_prototype(payload.prototype_id)
        if proto is None:
            raise HTTPException(
                status_code=404, detail=f"Unknown prototype_id: {payload.prototype_id}"
            )
        proto_id = proto.prototype_id
    else:
        proto = None
        proto_id = design_state.prototype_id

    body_style = payload.body_style if payload.body_style is not None else (
        proto.proportions.body_style
        if proto is not None and proto.prototype_id != design_state.prototype_id
        else design_state.body_style
    )
    if payload.selected_parts is not None:
        selected_parts = payload.selected_parts
    elif proto is not None and proto.prototype_id != design_state.prototype_id:
        selected_parts = dict(proto.selected_parts)
    else:
        selected_parts = dict(design_state.selected_parts)

    return run_design_test_bench(
        selected_parts,
        prototype_id=proto_id,
        body_style=body_style,
    )


@router.post("/api/design/compare", response_model=DesignCompareResponse)
def run_design_compare(
    payload: DesignCompareRequest,
    request: Request,
) -> DesignCompareResponse:
    """Compare any two EV builds across identical 4-benchmark physics & TCO suites."""
    design_state = _get_design_state(request.app)
    try:
        return compare_ev_builds(
            payload,
            active_parts=dict(design_state.selected_parts),
            active_prototype_id=design_state.prototype_id,
            active_body_style=design_state.body_style,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.websocket("/ws/design/v2")
async def websocket_design_v2(websocket: WebSocket) -> None:
    """Additive WebSocket channel pushing live 24-part Design Studio state, BOM, and test-bench updates."""
    await websocket.accept()
    app_obj = websocket.app
    sockets = _get_design_sockets(app_obj)
    sockets.add(websocket)

    design_state = _get_design_state(app_obj)
    rest_sim = _get_rest_sim(app_obj)
    initial_val = validate_design_build(
        design_state.selected_parts,
        prototype_id=design_state.prototype_id,
        body_style=design_state.body_style,
    )
    await websocket.send_json(
        _build_design_state_payload(
            design_state=design_state,
            validation=initial_val,
            sim=rest_sim,
            event_type="design_v2_state",
        )
    )

    try:
        while True:
            raw_text = await websocket.receive_text()
            try:
                msg = json.loads(raw_text)
            except json.JSONDecodeError:
                continue
            if not isinstance(msg, dict):
                continue

            cmd = msg.get("type")
            if cmd == "get_state":
                cur_state = _get_design_state(app_obj)
                cur_val = validate_design_build(
                    cur_state.selected_parts,
                    prototype_id=cur_state.prototype_id,
                    body_style=cur_state.body_style,
                )
                await websocket.send_json(
                    _build_design_state_payload(
                        design_state=cur_state,
                        validation=cur_val,
                        sim=_get_rest_sim(app_obj),
                        event_type="design_v2_state",
                    )
                )
            elif cmd == "load_prototype":
                pid = msg.get("prototype_id")
                proto = get_prototype(pid) if isinstance(pid, str) else None
                if proto is None:
                    await websocket.send_json(
                        {"type": "error", "detail": f"Unknown prototype_id: {pid}"}
                    )
                    continue
                st, val, sim = _apply_build_to_simulators(
                    app_obj,
                    dict(proto.selected_parts),
                    proto.prototype_id,
                    proto.proportions.body_style,
                )
                await _broadcast_design_state(
                    app_obj,
                    event_type="prototype_loaded",
                    design_state=st,
                    validation=val,
                    sim=sim,
                )
            elif cmd == "validate_build":
                parts_raw = msg.get("selected_parts")
                parts_dict = parts_raw if isinstance(parts_raw, dict) else dict(_get_design_state(app_obj).selected_parts)
                pid_raw = msg.get("prototype_id")
                pid_str = pid_raw if isinstance(pid_raw, str) else _get_design_state(app_obj).prototype_id
                val = validate_design_build(
                    {str(k): str(v) for k, v in parts_dict.items()},
                    prototype_id=pid_str,
                )
                await websocket.send_json(
                    {
                        "type": "validation_result",
                        "validation": val.model_dump(mode="json"),
                    }
                )
            elif cmd == "apply_build":
                parts_raw = msg.get("selected_parts")
                parts_dict = (
                    {str(k): str(v) for k, v in parts_raw.items()}
                    if isinstance(parts_raw, dict)
                    else dict(_get_design_state(app_obj).selected_parts)
                )
                pid_raw = msg.get("prototype_id")
                pid_str = pid_raw if isinstance(pid_raw, str) else _get_design_state(app_obj).prototype_id
                auto_fix = bool(msg.get("auto_fix", False))
                st, val, sim = _apply_build_to_simulators(
                    app_obj,
                    parts_dict,
                    pid_str,
                    None,
                    auto_fix=auto_fix,
                )
                await _broadcast_design_state(
                    app_obj,
                    event_type="design_applied",
                    design_state=st,
                    validation=val,
                    sim=sim,
                )
            elif cmd == "run_test_bench":
                cur_state = _get_design_state(app_obj)
                parts_raw = msg.get("selected_parts")
                parts_dict = (
                    {str(k): str(v) for k, v in parts_raw.items()}
                    if isinstance(parts_raw, dict)
                    else dict(cur_state.selected_parts)
                )
                pid_raw = msg.get("prototype_id")
                pid_str = pid_raw if isinstance(pid_raw, str) else cur_state.prototype_id
                tb = await asyncio.to_thread(
                    run_design_test_bench,
                    parts_dict,
                    prototype_id=pid_str,
                    body_style=cur_state.body_style,
                )
                await websocket.send_json(
                    {
                        "type": "test_bench_result",
                        "test_bench": tb.model_dump(mode="json"),
                    }
                )
    except (WebSocketDisconnect, RuntimeError, ConnectionResetError, OSError):
        pass
    finally:
        sockets.discard(websocket)
