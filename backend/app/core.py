from __future__ import annotations

import bcrypt
import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
import uuid
from collections.abc import Mapping
from contextlib import contextmanager
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlparse

import jwt
from fastapi import Request
from fastapi.responses import JSONResponse, Response

ROOT = Path(__file__).resolve().parents[2]


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_env(ROOT / ".env")

SESSION_COOKIE = "devsphere_session"
AUTH_SECRET = os.getenv("AUTH_SECRET", "dev-only-secret-change-me")
SESSION_DAYS = 7


REMOTE_DATABASE_PREFIXES = ("libsql://", "https://", "http://")


def database_url() -> str:
    return os.getenv("DATABASE_URL", os.getenv("TURSO_DATABASE_URL", "file:./dev.db"))


def database_path() -> Path:
    raw = database_url()
    if raw.startswith("file:"):
        raw = raw[5:]
    path = Path(raw)
    if not path.is_absolute():
        path = ROOT / "prisma" / path
    return path


def remote_database_config() -> tuple[str, str] | None:
    raw = database_url()
    token = os.getenv("TURSO_AUTH_TOKEN", "")
    if not raw.startswith(REMOTE_DATABASE_PREFIXES):
        return None
    if not token:
        raise RuntimeError("TURSO_AUTH_TOKEN is required when DATABASE_URL uses libSQL or HTTPS.")
    return raw, token


DB_PATH = database_path()
REMOTE_DATABASE = remote_database_config()


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400, code: str = "Error") -> None:
        super().__init__(message)
        self.message = message
        self.status = status
        self.code = code


def ok(data: Any, status: int = 200) -> JSONResponse:
    return JSONResponse({"data": data}, status_code=status)


def fail(message: str, status: int = 400, code: str = "Error") -> JSONResponse:
    return JSONResponse({"error": {"message": message, "code": code}}, status_code=status)


class DbRow(Mapping[str, Any]):
    def __init__(self, keys: list[str], values: tuple[Any, ...]) -> None:
        self._keys = keys
        self._values = values

    def __getitem__(self, key: str | int) -> Any:
        if isinstance(key, int):
            return self._values[key]
        try:
            index = self._keys.index(key)
        except ValueError:
            raise KeyError(key) from None
        return self._values[index]

    def __iter__(self) -> Iterator[str]:
        return iter(self._keys)

    def __len__(self) -> int:
        return len(self._keys)


class DbCursor:
    def __init__(self, cursor: Any) -> None:
        self._cursor = cursor
        self._keys: list[str] | None = None

    def _column_names(self) -> list[str]:
        if self._keys is None:
            description = getattr(self._cursor, "description", None) or []
            self._keys = [str(column[0]) for column in description]
        return self._keys

    def _adapt(self, value: Any) -> Any:
        if isinstance(value, Mapping):
            return value
        values = tuple(value)
        keys = self._column_names()
        if keys and len(keys) == len(values):
            return DbRow(keys, values)
        return value

    def fetchone(self) -> Any:
        value = self._cursor.fetchone()
        return self._adapt(value) if value is not None else None

    def fetchall(self) -> list[Any]:
        return [self._adapt(value) for value in self._cursor.fetchall()]

    @property
    def rowcount(self) -> int:
        return int(getattr(self._cursor, "rowcount", 0))

    @property
    def lastrowid(self) -> Any:
        return getattr(self._cursor, "lastrowid", None)


class DbConnection:
    def __init__(self, connection: Any) -> None:
        self._connection = connection

    def execute(self, sql: str, params: tuple = ()) -> DbCursor:
        return DbCursor(self._connection.execute(sql, params))

    def executemany(self, sql: str, params: Any) -> DbCursor:
        return DbCursor(self._connection.executemany(sql, params))

    def commit(self) -> None:
        self._connection.commit()

    def rollback(self) -> None:
        self._connection.rollback()

    def close(self) -> None:
        self._connection.close()


def connect_db() -> DbConnection:
    if REMOTE_DATABASE:
        url, token = REMOTE_DATABASE
        try:
            import turso_serverless
        except ImportError as exc:
            raise RuntimeError("Install backend/requirements.txt to use Turso/libSQL.") from exc
        connection = turso_serverless.connect(url, auth_token=token)
        return DbConnection(connection)
    connection = sqlite3.connect(DB_PATH, timeout=15, isolation_level=None)
    connection.row_factory = sqlite3.Row
    return DbConnection(connection)


@contextmanager
def db() -> Iterator[DbConnection]:
    connection = connect_db()
    if REMOTE_DATABASE:
        try:
            connection.execute("PRAGMA foreign_keys=ON")
        except Exception:
            pass
    else:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=15000")
    try:
        connection.execute("BEGIN")
        yield connection
        connection.execute("COMMIT")
    except Exception:
        try:
            connection.execute("ROLLBACK")
        except Exception:
            pass
        raise
    finally:
        connection.close()


def rows(connection: DbConnection, sql: str, params: tuple = ()) -> list[Any]:
    return list(connection.execute(sql, params).fetchall())


def row(connection: DbConnection, sql: str, params: tuple = ()) -> Any:
    return connection.execute(sql, params).fetchone()


def scalar(connection: DbConnection, sql: str, params: tuple = ()) -> Any:
    found = connection.execute(sql, params).fetchone()
    return found[0] if found else None


def insert(connection: DbConnection, table: str, values: dict[str, Any]) -> str:
    columns = list(values.keys())
    quoted = ", ".join(f'"{c}"' for c in columns)
    placeholders = ", ".join("?" for _ in columns)
    sql = f'INSERT INTO "{table}" ({quoted}) VALUES ({placeholders})'
    connection.execute(sql, tuple(values[c] for c in columns))
    return str(values.get("id", ""))


def update(connection: DbConnection, table: str, values: dict[str, Any], where: str, params: tuple = ()) -> None:
    if not values:
        return
    sets = ", ".join(f'"{k}"=?' for k in values)
    connection.execute(f'UPDATE "{table}" SET {sets} WHERE {where}', tuple(values.values()) + params)


def remove(connection: DbConnection, table: str, where: str, params: tuple = ()) -> None:
    connection.execute(f'DELETE FROM "{table}" WHERE {where}', params)


def uid() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S") + uuid.uuid4().hex[:20]


def now_ms() -> int:
    return int(time.time() * 1000)


def iso(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return datetime.fromtimestamp(value / 1000, timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(value, str) and re.fullmatch(r"\d{12,17}", value):
        return datetime.fromtimestamp(int(value) / 1000, timezone.utc).isoformat().replace("+00:00", "Z")
    return value


def public(value: Any) -> Any:
    if isinstance(value, Mapping) and not isinstance(value, dict):
        value = dict(value)
    if isinstance(value, list):
        return [public(item) for item in value]
    if isinstance(value, dict):
        result = {}
        for key, item in value.items():
            result[key] = iso(item) if ("At" in key or key.endswith("Date")) else public(item)
        return result
    return value


def parse_json(value: Any, default: Any) -> Any:
    if value is None or value == "":
        return default
    if not isinstance(value, str):
        return value
    try:
        return json.loads(value)
    except (json.JSONDecodeError, TypeError):
        return default


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def sha1(value: str) -> str:
    return hashlib.sha1(value.encode("utf-8")).hexdigest()


def random_token() -> str:
    return secrets.token_urlsafe(32)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def public_user(user: sqlite3.Row | dict[str, Any]) -> dict[str, Any]:
    data = dict(user)
    data.pop("passwordHash", None)
    return public(data)


def create_session(connection: sqlite3.Connection, user_id: str, response: Response) -> Response:
    issued = int(time.time())
    token = jwt.encode(
        {"sub": user_id, "iat": issued, "exp": issued + SESSION_DAYS * 86400, "jti": secrets.token_urlsafe(12)},
        AUTH_SECRET,
        algorithm="HS256",
    )
    insert(connection, "Session", {
        "id": uid(),
        "tokenHash": sha256(token),
        "userId": user_id,
        "expiresAt": now_ms() + SESSION_DAYS * 86400000,
        "createdAt": now_ms(),
    })
    response.set_cookie(
        SESSION_COOKIE,
        token,
        httponly=True,
        samesite="lax",
        secure=os.getenv("APP_ENV") == "production",
        path="/",
        max_age=SESSION_DAYS * 86400,
    )
    return response


def destroy_session(connection: sqlite3.Connection, request: Request, response: Response) -> Response:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        remove(connection, "Session", "tokenHash=?", (sha256(token),))
    response.delete_cookie(SESSION_COOKIE, path="/")
    return response


def current_user(request: Request) -> dict[str, Any]:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise ApiError("Authentication required.", 401, "UNAUTHORIZED")
    try:
        payload = jwt.decode(token, AUTH_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise ApiError("Your session is invalid.", 401, "UNAUTHORIZED")
    user_id = str(payload.get("sub", ""))
    if not user_id:
        raise ApiError("Your session is invalid.", 401, "UNAUTHORIZED")
    with db() as connection:
        session = row(connection, "SELECT * FROM Session WHERE tokenHash=?", (sha256(token),))
        if not session or int(session["expiresAt"] or 0) <= now_ms():
            raise ApiError("Your session has expired.", 401, "UNAUTHORIZED")
        user = row(connection, "SELECT * FROM User WHERE id=?", (user_id,))
        if not user:
            raise ApiError("Your account no longer exists.", 401, "UNAUTHORIZED")
        return public_user(user)


def current_recruiter(request: Request) -> dict[str, Any]:
    user = current_user(request)
    if user.get("role") != "RECRUITER":
        raise ApiError("Recruiter access required.", 403, "FORBIDDEN")
    return user


def assert_same_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if not origin:
        return
    allowed = {
        request.headers.get("host") or "",
        request.headers.get("x-forwarded-host") or "",
        urlparse(os.getenv("NEXT_PUBLIC_APP_URL", "http://localhost:3000")).netloc,
    }
    if urlparse(origin).netloc not in allowed:
        raise ApiError("Cross-origin request blocked.", 403, "FORBIDDEN")


_RATE_BUCKETS: dict[str, list[int]] = {}


def rate_limit(key: str, limit: int, window_ms: int) -> None:
    now = now_ms()
    bucket = [stamp for stamp in _RATE_BUCKETS.get(key, []) if stamp > now - window_ms]
    if len(bucket) >= limit:
        raise ApiError("Too many requests. Please try again shortly.", 429, "RATE_LIMITED")
    bucket.append(now)
    _RATE_BUCKETS[key] = bucket


_NOTIFY_GROUPS = {
    "FOLLOW": "follows",
    "CONNECTION": "connections",
    "LIKE": "interactions",
    "COMMENT": "interactions",
    "REPOSITORY": "repositories",
    "PULL_REQUEST": "repositories",
    "JOB": "jobs",
    "LEARNING": "learning",
    "CHALLENGE": "learning",
    "SYSTEM": "follows",
}

_NOTIFY_DEFAULTS = {
    "follows": True,
    "connections": True,
    "interactions": True,
    "repositories": True,
    "jobs": True,
    "learning": True,
}


def notify(connection: sqlite3.Connection, user_id: str, kind: str, title: str, body: str | None = None, link: str | None = None) -> None:
    preference = row(connection, "SELECT flags FROM NotificationPreference WHERE userId=?", (user_id,))
    flags = {**_NOTIFY_DEFAULTS, **parse_json(preference["flags"] if preference else None, {})}
    channel = _NOTIFY_GROUPS.get(kind, "follows")
    if flags.get(channel) is False:
        return
    insert(connection, "Notification", {
        "id": uid(),
        "userId": user_id,
        "type": kind,
        "title": title,
        "body": body,
        "link": link,
        "read": 0,
        "createdAt": now_ms(),
    })


def make_sha(seed: str) -> str:
    return hashlib.sha1(f"{seed}{time.time()}{secrets.token_hex(8)}".encode("utf-8")).hexdigest()[:40]


def blob_hash(content: str) -> str:
    return sha1(content)


def create_snapshot(files: list[dict[str, str]]) -> str:
    ordered = sorted(files, key=lambda item: item.get("path", ""))
    return dumps([
        {"path": item["path"], "content": item.get("content", ""), "hash": blob_hash(item.get("content", ""))}
        for item in ordered
    ])


def read_snapshot(snapshot: str | None) -> list[dict[str, str]]:
    parsed = parse_json(snapshot, [])
    return parsed if isinstance(parsed, list) else []


def diff_text(before: str, after: str) -> list[dict[str, str]]:
    a = before.split("\n")
    b = after.split("\n")
    matcher = SequenceMatcher(None, a, b, autojunk=False)
    result: list[dict[str, str]] = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            result.extend({"type": "same", "text": line} for line in a[i1:i2])
        else:
            result.extend({"type": "del", "text": line} for line in a[i1:i2])
            result.extend({"type": "add", "text": line} for line in b[j1:j2])
    return result


def diff_snapshots(before_snapshot: str | None, after_snapshot: str | None) -> list[dict[str, Any]]:
    before = {item.get("path"): item.get("content", "") for item in read_snapshot(before_snapshot)}
    after = {item.get("path"): item.get("content", "") for item in read_snapshot(after_snapshot)}
    diffs: list[dict[str, Any]] = []
    for path in sorted(set(before) | set(after)):
        if path not in before:
            diffs.append({"path": path, "status": "added", "lines": [{"type": "add", "text": line} for line in after[path].split("\n")]})
        elif path not in after:
            diffs.append({"path": path, "status": "removed", "lines": [{"type": "del", "text": line} for line in before[path].split("\n")]})
        elif before[path] != after[path]:
            diffs.append({"path": path, "status": "modified", "lines": diff_text(before[path], after[path])})
    return diffs


def diff_stats(diffs: list[dict[str, Any]]) -> dict[str, int]:
    added = sum(1 for item in diffs for line in item.get("lines", []) if line.get("type") == "add")
    removed = sum(1 for item in diffs for line in item.get("lines", []) if line.get("type") == "del")
    return {"added": added, "removed": removed}


def assert_safe_path(path: str) -> None:
    if not path or path.startswith("/") or ".." in path.replace("\\", "/").split("/"):
        raise ApiError("Use a relative file path without traversal segments.", 400)


def owned_repository(connection: sqlite3.Connection, repository_id: str, user_id: str) -> sqlite3.Row:
    repository = row(connection, "SELECT * FROM Repository WHERE id=?", (repository_id,))
    if not repository or repository["ownerId"] != user_id:
        raise ApiError("Repository not found.", 404)
    return repository


def visible_repository(connection: sqlite3.Connection, repository_id: str, user_id: str) -> sqlite3.Row:
    repository = row(
        connection,
        "SELECT * FROM Repository WHERE id=? AND (ownerId=? OR visibility='PUBLIC')",
        (repository_id, user_id),
    )
    if not repository:
        raise ApiError("Repository not found.", 404)
    return repository
