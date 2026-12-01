from __future__ import annotations

from fastapi import APIRouter, File, Form, Request, UploadFile
from fastapi.responses import JSONResponse

from ..core import (
    ApiError,
    assert_same_origin,
    current_user,
    db,
    insert,
    now_ms,
    ok,
    public,
    remove,
    row,
    rows,
    scalar,
    uid,
    update,
)
from ..storage import delete_upload, save_upload

router = APIRouter(tags=["uploads"])

KINDS = {"AVATAR", "PHOTO", "VIDEO", "CERTIFICATE"}
DEFAULT_TITLES = {
    "AVATAR": "Profile picture",
    "PHOTO": "Portfolio photo",
    "VIDEO": "Portfolio video",
    "CERTIFICATE": "Certificate",
}


@router.post("/api/uploads")
async def create_upload(
    request: Request,
    file: UploadFile = File(...),
    kind: str = Form(...),
    title: str = Form(""),
) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    kind = kind.strip().upper()
    if kind not in KINDS:
        raise ApiError("Choose a valid upload type.", 400)

    url, mime_type, size = await save_upload(file, user["id"], kind)
    asset_id = uid()
    cleaned_title = (title or "").strip()[:120] or DEFAULT_TITLES[kind]
    old_urls: list[str] = []

    with db() as connection:
        if kind == "AVATAR":
            old_urls = [item["url"] for item in rows(connection, "SELECT url FROM MediaAsset WHERE userId=? AND kind='AVATAR'", (user["id"],))]
            remove(connection, "MediaAsset", "userId=? AND kind='AVATAR'", (user["id"],))
            update(connection, "User", {"avatarUrl": url, "updatedAt": now_ms()}, "id=?", (user["id"],))
        insert(connection, "MediaAsset", {
            "id": asset_id,
            "userId": user["id"],
            "kind": kind,
            "title": cleaned_title,
            "url": url,
            "mimeType": mime_type,
            "size": size,
            "createdAt": now_ms(),
        })
        asset = row(connection, "SELECT * FROM MediaAsset WHERE id=?", (asset_id,))

    for old_url in old_urls:
        if old_url != url:
            delete_upload(old_url)
    return ok(public(asset), 201)


@router.post("/api/post-uploads")
async def create_post_upload(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(""),
) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type.startswith("video/"):
        kind = "VIDEO"
    elif content_type.startswith("image/"):
        kind = "PHOTO"
    else:
        raise ApiError("Attach a photo or video.", 400, "UNSUPPORTED_FILE")
    url, mime_type, size = await save_upload(file, user["id"], kind)
    return ok({
        "url": url,
        "mimeType": mime_type,
        "size": size,
        "type": "video" if kind == "VIDEO" else "image",
        "title": (title or file.filename or "").strip()[:120],
    }, 201)


@router.delete("/api/uploads/{asset_id}")
def delete_asset(asset_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        asset = row(connection, "SELECT * FROM MediaAsset WHERE id=?", (asset_id,))
        if not asset:
            raise ApiError("Upload not found.", 404)
        if asset["userId"] != user["id"]:
            raise ApiError("You cannot remove this upload.", 403)
        remove(connection, "MediaAsset", "id=?", (asset_id,))
        avatar_cleared = False
        if asset["kind"] == "AVATAR" and scalar(connection, "SELECT avatarUrl FROM User WHERE id=?", (user["id"],)) == asset["url"]:
            update(connection, "User", {"avatarUrl": None, "updatedAt": now_ms()}, "id=?", (user["id"],))
            avatar_cleared = True
    delete_upload(asset["url"])
    return ok({"deleted": True, "avatarCleared": avatar_cleared})
