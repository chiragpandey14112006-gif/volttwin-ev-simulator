from __future__ import annotations

from fastapi import APIRouter, Request

from app.api.design_routes import _get_design_state
from app.api.mission_routes import _gather_all_sims
from app.assistant.engine import (
    AssistantAskRequest,
    AssistantAskResponse,
    answer_engineering_question,
)

router = APIRouter(tags=["assistant"])


@router.post("/api/assistant/ask", response_model=AssistantAskResponse)
def ask_volttwin_assistant(
    body: AssistantAskRequest,
    request: Request,
) -> AssistantAskResponse:
    """Answer engineering questions using live 20 Hz telemetry, environment, DTCs, and 24-part BOM."""
    sims = _gather_all_sims(request, body.session_id)
    design_state = _get_design_state(request.app)
    return answer_engineering_question(
        question=body.question,
        sim=sims[0],
        design_parts=dict(design_state.selected_parts),
        design_proto_id=design_state.prototype_id,
        design_body_style=design_state.body_style,
    )
