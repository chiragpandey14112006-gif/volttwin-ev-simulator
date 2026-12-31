from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response

from app.api.design_routes import (
    DesignV2ApplyResponse,
    _apply_build_to_simulators,
    _get_design_state,
    _serialize_sim_profile,
)
from app.storage.garage import (
    GarageBuildRecord,
    GarageDeleteResponse,
    GarageListResponse,
    GarageSaveRequest,
    GarageStore,
    resolve_garage_db_path,
)
from app.storage.pdf_report import (
    EngineeringPdfRequest,
    generate_engineering_pdf_certificate,
)

router = APIRouter(tags=["garage-and-reports"])


def _get_garage_store(app_obj: object) -> GarageStore:
    target_path = resolve_garage_db_path()
    store: GarageStore | None = getattr(app_obj, "garage_store", None)
    if store is None or store.db_path != target_path:
        store = GarageStore(db_path=target_path)
        setattr(app_obj, "garage_store", store)
    return store


def _slugify(name: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_-]+", "_", name.strip()).strip("_")
    return cleaned[:48] or "Custom_EV_Build"


@router.get("/api/garage/builds", response_model=GarageListResponse)
def list_garage_builds(request: Request) -> GarageListResponse:
    """List all locally persisted EV builds from SQLite garage."""
    store = _get_garage_store(request.app.state)
    builds = store.list_builds()
    return GarageListResponse(total_builds=len(builds), builds=builds)


@router.post("/api/garage/builds", response_model=GarageBuildRecord)
def save_garage_build(payload: GarageSaveRequest, request: Request) -> GarageBuildRecord:
    """Validate and persist an EV 24-part build into SQLite garage."""
    store = _get_garage_store(request.app.state)
    design_state = _get_design_state(request.app)
    parts = dict(payload.selected_parts) if "selected_parts" in payload.model_fields_set else dict(design_state.selected_parts)
    proto_id = None if payload.prototype_id == "custom" else (
        payload.prototype_id
        if "prototype_id" in payload.model_fields_set
        else design_state.prototype_id
    )
    body_style = payload.body_style if payload.body_style is not None else design_state.body_style
    resolved_req = GarageSaveRequest(
        name=payload.name,
        notes=payload.notes,
        prototype_id=proto_id,
        body_style=body_style,
        selected_parts=parts,
        test_bench=payload.test_bench,
    )
    return store.save_build(resolved_req)


@router.post("/api/garage/builds/{build_id}/duplicate", response_model=GarageBuildRecord)
def duplicate_garage_build(build_id: str, request: Request) -> GarageBuildRecord:
    """Duplicate an existing SQLite garage build under a Copy name."""
    store = _get_garage_store(request.app.state)
    duplicated = store.duplicate_build(build_id)
    if duplicated is None:
        raise HTTPException(status_code=404, detail=f"Garage build not found: {build_id}")
    return duplicated


@router.post("/api/garage/builds/{build_id}/load", response_model=DesignV2ApplyResponse)
def load_garage_build_into_twin(build_id: str, request: Request) -> DesignV2ApplyResponse:
    """Load a persisted SQLite garage build into Design Studio and live simulators."""
    store = _get_garage_store(request.app.state)
    record = store.get_build(build_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Garage build not found: {build_id}")

    design_state, validation, rest_sim = _apply_build_to_simulators(
        request.app,
        dict(record.selected_parts),
        record.prototype_id,
        record.body_style,
        auto_fix=False,
    )
    return DesignV2ApplyResponse(
        status="applied",
        prototype_id=design_state.prototype_id,
        selected_parts=dict(design_state.selected_parts),
        bom=validation.bom,
        validation=validation,
        vehicle_specs=validation.vehicle_specs,
        proportions=validation.proportions,
        visual_architecture=validation.proportions.to_visual_architecture(),
        simulator_profile=_serialize_sim_profile(rest_sim),
        applied_legacy_specs={k: v for k, v in rest_sim.parts_health.get_specs().items()},
    )


@router.delete("/api/garage/builds/{build_id}", response_model=GarageDeleteResponse)
def delete_garage_build(build_id: str, request: Request) -> GarageDeleteResponse:
    """Delete a saved build from SQLite garage."""
    store = _get_garage_store(request.app.state)
    deleted = store.delete_build(build_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Garage build not found: {build_id}")
    return GarageDeleteResponse(status="deleted", build_id=build_id)


@router.post("/api/reports/pdf")
def export_engineering_pdf_report(
    payload: EngineeringPdfRequest, request: Request
) -> Response:
    """Generate a 2-page branded PDF Engineering Test Certificate for the active or custom build."""
    design_state = _get_design_state(request.app)
    parts = dict(payload.selected_parts) if "selected_parts" in payload.model_fields_set else dict(design_state.selected_parts)
    proto_id = None if payload.prototype_id == "custom" else (
        payload.prototype_id
        if "prototype_id" in payload.model_fields_set
        else design_state.prototype_id
    )
    body_style = payload.body_style if payload.body_style is not None else design_state.body_style
    resolved_req = EngineeringPdfRequest(
        build_name=payload.build_name,
        prototype_id=proto_id,
        body_style=body_style,
        selected_parts=parts,
        home_charge_share_pct=payload.home_charge_share_pct,
        solar_hours_discount=payload.solar_hours_discount,
        monthly_km=payload.monthly_km,
    )
    pdf_bytes = generate_engineering_pdf_certificate(resolved_req)
    filename = f"VoltTwin_Engineering_Certificate_{_slugify(payload.build_name)}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Report-Pages": "2",
        },
    )
