from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse, StreamingResponse

from .. import ai_service
from ..core import ApiError, assert_same_origin, current_user, ok, rate_limit

router = APIRouter()

GUIDELINES = [
    "Search first — someone may have solved the same problem already.",
    "Include the exact error message and the line that triggers it.",
    "Share a minimal snippet, not your whole project.",
    "State what you expected, what happened, and what you already tried.",
    "Add your language, runtime version and any relevant constraint.",
    "Never paste secrets, tokens or private data.",
]

MODES = {
    "GUIDE": "Guide the student step by step. Ask for missing context instead of guessing. Prefer hints over full answers.",
    "DEBUG": "Act as a debugging partner. Identify likely causes, give diagnostic steps and explain the reasoning.",
    "EXPLAIN": "Explain the concept or code clearly with a small concrete example, then summarise the key takeaway.",
    "REVIEW": "Review the approach for correctness, readability and edge cases. Give prioritised, actionable feedback.",
}


@router.get("/api/help/status")
def help_status() -> JSONResponse:
    status = ai_service.ai_status()
    return ok({
        **status,
        "aiEnabled": status["configured"],
        "guidelines": GUIDELINES,
        "modes": list(MODES),
    })


@router.post("/api/help/stream")
def help_stream(request: Request, body: dict[str, Any] = Body(...)) -> StreamingResponse:
    assert_same_origin(request)
    user = current_user(request)
    rate_limit(f"help:{user['id']}", 40, 3600000)
    payload = dict(body)
    payload["feature"] = "study"
    mode = str(payload.get("mode") or "GUIDE").upper()
    if mode not in MODES:
        mode = "GUIDE"
    payload["mode"] = mode
    question = str(payload.get("question") or "").strip()
    if not question or len(question) > 6000:
        raise ApiError("Ask a question of at most 6000 characters.", 400)
    parsed = ai_service.parse_body(payload)
    return StreamingResponse(ai_service.ai_events(user["id"], parsed), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "Connection": "keep-alive",
    })
