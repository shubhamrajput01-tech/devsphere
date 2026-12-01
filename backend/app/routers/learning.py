from __future__ import annotations

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse

from ..core import (
    ApiError,
    assert_same_origin,
    current_user,
    db,
    insert,
    now_ms,
    ok,
    parse_json,
    public,
    remove,
    row,
    rows,
    uid,
    update,
)

router = APIRouter(tags=["learning"])


def date_ms(value: Any) -> int | None:
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return int(value)
    text = str(value).strip()
    if text.isdigit():
        return int(text)
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return int(parsed.timestamp() * 1000)
    except ValueError:
        raise ApiError("Enter a valid target date.", 400)


def enrollment(connection, user_id: str, roadmap_id: str):
    return row(connection, "SELECT * FROM UserRoadmap WHERE userId=? AND roadmapId=?", (user_id, roadmap_id))


@router.get("/api/roadmaps")
def list_roadmaps(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        roadmaps = rows(connection, "SELECT * FROM Roadmap ORDER BY title ASC", ())
        result = []
        for item in roadmaps:
            total = connection.execute("SELECT COUNT(*) FROM Lesson WHERE roadmapId=?", (item["id"],)).fetchone()[0]
            completed = connection.execute("SELECT COUNT(*) FROM UserProgress WHERE userId=? AND roadmapId=?", (user["id"], item["id"])).fetchone()[0]
            enrolled = enrollment(connection, user["id"], item["id"])
            result.append({
                **dict(item), "total": total, "completed": completed,
                "enrolled": bool(enrolled), "lastLessonId": enrolled["lastLessonId"] if enrolled else None,
            })
        return ok(result)


@router.get("/api/roadmaps/{slug}")
def get_roadmap(slug: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        roadmap = row(connection, "SELECT * FROM Roadmap WHERE slug=?", (slug,))
        if not roadmap:
            raise ApiError("Roadmap not found.", 404)
        enrolled = enrollment(connection, user["id"], roadmap["id"])
        lessons = rows(connection, "SELECT * FROM Lesson WHERE roadmapId=? ORDER BY \"order\" ASC", (roadmap["id"],))
        lesson_data = []
        for lesson in lessons:
            done = row(connection, "SELECT id FROM UserProgress WHERE userId=? AND lessonId=?", (user["id"], lesson["id"]))
            lesson_data.append({
                **public(dict(lesson)),
                "completed": bool(done),
                "exercises": public(parse_json(lesson["exercises"], None)),
            })
        return ok({
            **public(dict(roadmap)),
            "enrolled": bool(enrolled),
            "lastLessonId": enrolled["lastLessonId"] if enrolled else None,
            "lessons": lesson_data,
        })


def enroll_user(slug: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        roadmap = row(connection, "SELECT * FROM Roadmap WHERE slug=?", (slug,))
        if not roadmap:
            raise ApiError("Roadmap not found.", 404)
        existing = enrollment(connection, user["id"], roadmap["id"])
        if not existing:
            insert(connection, "UserRoadmap", {
                "id": uid(), "userId": user["id"], "roadmapId": roadmap["id"], "enrolledAt": now_ms(),
            })
            from ..core import notify
            notify(connection, user["id"], "LEARNING", "Roadmap started", f"You enrolled in {roadmap['title']}.", f"/roadmap/{roadmap['slug']}")
        return ok(public(existing or enrollment(connection, user["id"], roadmap["id"])), 201)


@router.post("/api/roadmaps/{slug}/enroll")
def enroll(slug: str, request: Request) -> JSONResponse:
    return enroll_user(slug, request)


@router.post("/api/roadmaps/{slug}/progress")
def enroll_progress(slug: str, request: Request) -> JSONResponse:
    return enroll_user(slug, request)


@router.patch("/api/roadmaps/{slug}/progress")
def patch_progress(slug: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    lesson_id = str(body.get("lessonId", ""))
    completed = body.get("completed", True) is not False
    with db() as connection:
        roadmap = row(connection, "SELECT * FROM Roadmap WHERE slug=?", (slug,))
        if not roadmap:
            raise ApiError("Roadmap not found.", 404)
        lesson = row(connection, "SELECT id FROM Lesson WHERE id=? AND roadmapId=?", (lesson_id, roadmap["id"]))
        if not lesson:
            raise ApiError("Lesson not found.", 404)
        if completed:
            if not row(connection, "SELECT id FROM UserProgress WHERE userId=? AND lessonId=?", (user["id"], lesson_id)):
                insert(connection, "UserProgress", {
                    "id": uid(), "userId": user["id"], "lessonId": lesson_id,
                    "roadmapId": roadmap["id"], "completedAt": now_ms(),
                })
        else:
            remove(connection, "UserProgress", "userId=? AND lessonId=?", (user["id"], lesson_id))
        current = enrollment(connection, user["id"], roadmap["id"])
        if current:
            update(connection, "UserRoadmap", {"lastLessonId": lesson_id}, "id=?", (current["id"],))
        return ok({"lessonId": lesson_id, "completed": completed})


@router.get("/api/goals")
def list_goals(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        goals = rows(connection, """
            SELECT * FROM LearningGoal WHERE userId=?
            ORDER BY completed ASC, createdAt DESC
        """, (user["id"],))
        return ok(public(goals))


@router.post("/api/goals")
def create_goal(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    text = str(body.get("text", "")).strip()
    if not text or len(text) > 300:
        raise ApiError("Enter a goal of at most 300 characters.", 400)
    goal_id = uid()
    with db() as connection:
        insert(connection, "LearningGoal", {
            "id": goal_id, "userId": user["id"], "text": text[:300],
            "targetDate": date_ms(body.get("targetDate")),
            "completed": 1 if body.get("completed") else 0,
            "createdAt": now_ms(),
        })
        return ok(public(row(connection, "SELECT * FROM LearningGoal WHERE id=?", (goal_id,))), 201)


@router.patch("/api/goals/{goal_id}")
def patch_goal(goal_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        goal = row(connection, "SELECT id FROM LearningGoal WHERE id=? AND userId=?", (goal_id, user["id"]))
        if not goal:
            raise ApiError("Goal not found.", 404)
        values: dict[str, Any] = {}
        if "completed" in body:
            values["completed"] = 1 if body["completed"] else 0
        if "text" in body:
            text = str(body["text"]).strip()
            if not text:
                raise ApiError("Goal text cannot be empty.", 400)
            values["text"] = text[:300]
        update(connection, "LearningGoal", values, "id=?", (goal_id,))
        return ok(public(row(connection, "SELECT * FROM LearningGoal WHERE id=?", (goal_id,))))


@router.delete("/api/goals/{goal_id}")
def delete_goal(goal_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        remove(connection, "LearningGoal", "id=? AND userId=?", (goal_id, user["id"]))
        return ok({"deleted": True})
