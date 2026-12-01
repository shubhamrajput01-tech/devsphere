from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse

from .. import question_search
from ..core import assert_same_origin, current_user, ok, rate_limit

router = APIRouter()


@router.get("/api/questions/search/status")
def search_status(request: Request) -> JSONResponse:
    assert_same_origin(request)
    current_user(request)
    return ok(question_search.provider_status())


@router.get("/api/questions/suggestions")
def question_suggestions(request: Request) -> JSONResponse:
    assert_same_origin(request)
    current_user(request)
    query = request.query_params.get("q", "").strip()
    try:
        limit = min(max(int(request.query_params.get("limit", "10")), 1), 20)
    except (TypeError, ValueError):
        limit = 10
    return ok(question_search.suggestions(query, limit))


@router.post("/api/questions/search")
async def combined_question_search(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    rate_limit(f"question-search:{user['id']}", 300, 3600000)
    filters = question_search.parse_search_body(body)
    return ok(await question_search.search_questions(filters))
