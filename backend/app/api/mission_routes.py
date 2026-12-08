from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from app.api.design_routes import (
    _apply_build_to_simulators,
    _get_design_state,
)
from app.missions.engine import (
    MISSION_DEF_MAP,
    MissionId,
    MissionSessionTracker,
    MissionsSnapshotResponse,
)
from app.physics.simulator import EVSimulator

router = APIRouter(tags=["lab-missions"])


def _get_mission_tracker(app_obj: object) -> MissionSessionTracker:
    tracker: MissionSessionTracker | None = getattr(app_obj, "mission_tracker", None)
    if tracker is None:
        tracker = MissionSessionTracker()
        setattr(app_obj, "mission_tracker", tracker)
    return tracker


def _gather_all_sims(request: Request, session_id: str | None) -> list[EVSimulator]:
    state = request.app.state
    sims: list[EVSimulator] = []
    sessions = getattr(state, "ws_sessions", set())
    if session_id:
        for s in list(sessions):
            if getattr(s, "session_id", None) == session_id:
                sims.append(s.sim)
    for s in list(sessions):
        if s.sim not in sims:
            sims.append(s.sim)
    rest_sim = getattr(state, "rest_sim", None)
    if rest_sim is not None and rest_sim not in sims:
        sims.append(rest_sim)
    if not sims:
        raise HTTPException(status_code=503, detail="Simulator session unavailable")
    return sims


@router.get("/api/missions", response_model=MissionsSnapshotResponse)
def get_lab_missions(
    request: Request,
    session_id: str | None = Query(default=None),
) -> MissionsSnapshotResponse:
    """Evaluate all 4 Guided Lab Missions against the active simulator and Design Studio state."""
    tracker = _get_mission_tracker(request.app.state)
    sims = _gather_all_sims(request, session_id)
    design_state = _get_design_state(request.app)
    return tracker.evaluate_all(
        sim=sims[0],
        design_parts=dict(design_state.selected_parts),
        design_proto_id=design_state.prototype_id,
        design_body_style=design_state.body_style,
    )


@router.post("/api/missions/{mission_id}/start", response_model=MissionsSnapshotResponse)
def start_lab_mission(
    mission_id: str,
    request: Request,
    session_id: str | None = Query(default=None),
) -> MissionsSnapshotResponse:
    """Launch a Guided Lab Mission and configure the simulator to its scenario."""
    if mission_id not in MISSION_DEF_MAP:
        raise HTTPException(status_code=404, detail=f"Unknown mission_id: {mission_id}")
    typed_id: MissionId = mission_id  # type: ignore[assignment]
    tracker = _get_mission_tracker(request.app.state)
    sims = _gather_all_sims(request, session_id)
    design_state = _get_design_state(request.app)

    updated_parts, updated_proto = tracker.start_mission(
        typed_id,
        sims=sims,
        design_parts=dict(design_state.selected_parts),
        design_proto_id=design_state.prototype_id,
        design_body_style=design_state.body_style,
    )
    if updated_parts is not None and updated_proto is not None:
        _apply_build_to_simulators(
            request.app,
            updated_parts,
            updated_proto,
            None,
            auto_fix=False,
        )
        design_state = _get_design_state(request.app)

    # Sync WS session configs so playing loop retains route/mode/multiplier
    sessions = getattr(request.app.state, "ws_sessions", set())
    for ws_sess in list(sessions):
        ws_sess.playing = True
        ws_sess.config = ws_sess.config.model_copy(
            update={
                "route_id": ws_sess.sim.route_id,
                "mode": ws_sess.sim.mode,
                "speed_multiplier": ws_sess.sim.speed_multiplier,
                "environment": ws_sess.sim.environment.model_copy(),
                "part_faults": ws_sess.sim.parts_health.get_part_faults(),
            }
        )

    return tracker.evaluate_all(
        sim=sims[0],
        design_parts=dict(design_state.selected_parts),
        design_proto_id=design_state.prototype_id,
        design_body_style=design_state.body_style,
    )


@router.post("/api/missions/reset", response_model=MissionsSnapshotResponse)
def reset_lab_mission(
    request: Request,
    session_id: str | None = Query(default=None),
) -> MissionsSnapshotResponse:
    """Clear active Guided Lab Mission timer without discarding best scores."""
    tracker = _get_mission_tracker(request.app.state)
    tracker.reset()
    sims = _gather_all_sims(request, session_id)
    design_state = _get_design_state(request.app)
    return tracker.evaluate_all(
        sim=sims[0],
        design_parts=dict(design_state.selected_parts),
        design_proto_id=design_state.prototype_id,
        design_body_style=design_state.body_style,
    )
