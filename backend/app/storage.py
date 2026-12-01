from __future__ import annotations

import io
import os
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import UploadFile

from .core import ApiError, ROOT

UPLOAD_ROOT = ROOT / "public" / "uploads"

ALLOWED_TYPES: dict[str, dict[str, str]] = {
    "AVATAR": {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    },
    "PHOTO": {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
    },
    "VIDEO": {
        "video/mp4": ".mp4",
        "video/webm": ".webm",
        "video/quicktime": ".mov",
    },
    "CERTIFICATE": {
        "application/pdf": ".pdf",
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    },
}

MAX_SIZES: dict[str, int] = {
    "AVATAR": 8 * 1024 * 1024,
    "PHOTO": 12 * 1024 * 1024,
    "VIDEO": 150 * 1024 * 1024,
    "CERTIFICATE": 20 * 1024 * 1024,
}


def extension_for(kind: str, content_type: str) -> str:
    extension = ALLOWED_TYPES.get(kind, {}).get(content_type.split(";")[0].strip().lower())
    if not extension:
        raise ApiError("That file type is not supported for this upload.", 400, "UNSUPPORTED_FILE")
    return extension


def cloudinary_config() -> Any:
    configured = bool(os.getenv("CLOUDINARY_URL")) or all(
        os.getenv(key)
        for key in ("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET")
    )
    if not configured:
        return None
    try:
        import cloudinary
        import cloudinary.api
        import cloudinary.uploader
    except ImportError as exc:
        raise RuntimeError("Install backend/requirements.txt to use Cloudinary storage.") from exc
    if os.getenv("CLOUDINARY_URL"):
        cloudinary.config(secure=True)
    else:
        cloudinary.config(
            cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME"),
            api_key=os.getenv("CLOUDINARY_API_KEY"),
            api_secret=os.getenv("CLOUDINARY_API_SECRET"),
            secure=True,
        )
    return cloudinary


def resource_type_for(kind: str, content_type: str) -> str:
    if kind == "VIDEO" or content_type.startswith("video/"):
        return "video"
    if content_type == "application/pdf":
        return "raw"
    return "image"


def cloudinary_asset(url: str) -> tuple[str, str] | None:
    parsed = urlparse(url)
    if "res.cloudinary.com" not in parsed.netloc:
        return None
    segments = [segment for segment in parsed.path.split("/") if segment]
    try:
        index = segments.index("upload")
    except ValueError:
        return None
    if index < 1:
        return None
    resource_type = segments[index - 1]
    if resource_type not in {"image", "video", "raw"}:
        return None
    rest = segments[index + 1 :]
    for position, segment in enumerate(rest):
        if segment.startswith("v") and segment[1:].isdigit():
            rest = rest[position + 1 :]
            break
    public_id = "/".join(rest)
    if not public_id:
        return None
    filename = public_id.rsplit("/", 1)[-1]
    if "." in filename:
        base, extension = filename.rsplit(".", 1)
        if 1 <= len(extension) <= 5:
            public_id = public_id[: -(len(extension) + 1)]
    return public_id, resource_type


async def save_upload(file: UploadFile, user_id: str, kind: str) -> tuple[str, str, int]:
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    extension = extension_for(kind, content_type)
    data = await file.read()
    if not data:
        raise ApiError("Choose a file before uploading.", 400)
    limit = MAX_SIZES.get(kind, 8 * 1024 * 1024)
    if len(data) > limit:
        raise ApiError(
            f"That file is too large. {kind.title()} uploads are limited to {limit // (1024 * 1024)} MB.",
            400,
            "FILE_TOO_LARGE",
        )

    cloudinary = cloudinary_config()
    if cloudinary:
        try:
            result = cloudinary.uploader.upload(
                io.BytesIO(data),
                resource_type=resource_type_for(kind, content_type),
                folder=f"devsphere/{user_id}",
                public_id=uuid.uuid4().hex,
                overwrite=False,
                unique_filename=False,
                use_filename=False,
            )
        except Exception as exc:
            raise ApiError("The upload could not be saved. Please try again.", 500, "UPLOAD_FAILED") from exc
        url = str(result.get("secure_url") or result.get("url") or "")
        if not url:
            raise ApiError("The upload could not be saved. Please try again.", 500, "UPLOAD_FAILED")
        return url, content_type, len(data)

    filename = f"{uuid.uuid4().hex}{extension}"
    directory = UPLOAD_ROOT / user_id
    directory.mkdir(parents=True, exist_ok=True)
    (directory / filename).write_bytes(data)
    return f"/uploads/{user_id}/{filename}", content_type, len(data)


def delete_upload(url: str) -> None:
    cloudinary = cloudinary_config()
    if cloudinary:
        asset = cloudinary_asset(url)
        if not asset:
            return
        public_id, resource_type = asset
        try:
            cloudinary.uploader.destroy(public_id, resource_type=resource_type, invalidate=True)
        except Exception:
            return
        return
    if not url.startswith("/uploads/"):
        return
    root = UPLOAD_ROOT.resolve()
    candidate = (UPLOAD_ROOT / url[len("/uploads/") :]).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        return
    if candidate.is_file():
        candidate.unlink()
