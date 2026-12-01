from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse

from ..core import (
    ApiError,
    assert_same_origin,
    current_user,
    db,
    dumps,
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

router = APIRouter(tags=["notifications"])

DEFAULTS = {
    "follows": True,
    "connections": True,
    "interactions": True,
    "repositories": True,
    "jobs": True,
    "learning": True,
}


def flags_for(connection, user_id: str) -> dict[str, bool]:
    stored = row(connection, "SELECT flags FROM NotificationPreference WHERE userId=?", (user_id,))
    return {**DEFAULTS, **parse_json(stored["flags"] if stored else None, {})}


@router.get("/api/notifications/preferences")
def get_preferences(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        return ok({"preferences": flags_for(connection, user["id"])})


@router.get("/api/notifications")
def list_notifications(request: Request) -> JSONResponse:
    user = current_user(request)
    try:
        limit = min(50, max(1, int(request.query_params.get("limit", "30"))))
    except ValueError:
        limit = 30
    with db() as connection:
        notifications = rows(connection, """
            SELECT * FROM Notification WHERE userId=? ORDER BY createdAt DESC LIMIT ?
        """, (user["id"], limit))
        return ok(public(notifications))


@router.patch("/api/notifications")
def patch_notifications(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        if "preferences" in body and isinstance(body["preferences"], dict):
            merged = flags_for(connection, user["id"])
            for key, value in body["preferences"].items():
                if key in DEFAULTS:
                    merged[key] = bool(value)
            stored = row(connection, "SELECT id FROM NotificationPreference WHERE userId=?", (user["id"],))
            if stored:
                update(connection, "NotificationPreference", {"flags": dumps(merged)}, "id=?", (stored["id"],))
            else:
                insert(connection, "NotificationPreference", {"id": uid(), "userId": user["id"], "flags": dumps(merged)})
            return ok({"preferences": merged})
        read = 1 if body.get("read", True) else 0
        if body.get("all"):
            update(connection, "Notification", {"read": read}, "userId=?", (user["id"],))
            return ok({"updated": True})
        notification_id = body.get("id")
        if not notification_id:
            raise ApiError("Select a notification.", 400)
        update(connection, "Notification", {"read": read}, "id=? AND userId=?", (notification_id, user["id"]))
        return ok({"updated": True})


@router.delete("/api/notifications")
def clear_notifications(request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        remove(connection, "Notification", "userId=?", (user["id"],))
        return ok({"cleared": True})
