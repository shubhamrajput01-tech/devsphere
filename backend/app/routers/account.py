from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse

from ..core import (
    ApiError,
    assert_same_origin,
    current_user,
    db,
    destroy_session,
    dumps,
    hash_password,
    insert,
    now_ms,
    ok,
    parse_json,
    public,
    random_token,
    public_user,
    remove,
    row,
    rows,
    uid,
    update,
    verify_password,
)

router = APIRouter(tags=["account"])

_PROFILE_JSON_FIELDS = ["skills", "languages", "education", "certificates", "showcase"]


def _table_exists(connection, table: str) -> bool:
    return bool(row(connection, "SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table,)))


def _profile_payload(profile):
    data = public(profile) if profile else None
    if data is not None:
        for field in _PROFILE_JSON_FIELDS:
            if field in data:
                parsed = parse_json(data[field], [])
                data[field] = parsed if isinstance(parsed, list) else []
    return data


@router.post("/api/onboarding")
def onboarding(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    skill_level = str(body.get("skillLevel", "BEGINNER")).upper()
    if skill_level not in {"BEGINNER", "INTERMEDIATE", "ADVANCED"}:
        raise ApiError("Please complete every onboarding field.", 400)
    interests = body.get("interests") or []
    languages = body.get("languages") or []
    with db() as connection:
        update(connection, "User", {
            "onboarded": 1,
            "skillLevel": skill_level,
            "interests": dumps(interests),
            "goals": str(body.get("goals", ""))[:1000],
            "preferredLanguage": str(body.get("preferredLanguage", "javascript"))[:50],
            "careerGoal": str(body.get("careerGoal", ""))[:300],
            "updatedAt": now_ms(),
        }, "id=?", (user["id"],))
        existing = row(connection, "SELECT id FROM Profile WHERE userId=?", (user["id"],))
        headline = f"{skill_level.capitalize()} developer"
        if existing:
            update(connection, "Profile", {
                "languages": dumps(languages), "skills": dumps(interests), "isPublic": 1,
            }, "userId=?", (user["id"],))
        else:
            insert(connection, "Profile", {
                "id": uid(), "userId": user["id"], "headline": headline,
                "skills": dumps(interests), "languages": dumps(languages),
                "isPublic": 1, "updatedAt": now_ms(),
            })
        from ..core import notify
        notify(connection, user["id"], "LEARNING", "Your workspace is ready", "Complete a lesson or solve a problem to start building your streak.")
        return ok({"onboarded": True})


@router.get("/api/companies")
def companies(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        return ok(public(rows(connection, "SELECT * FROM Company WHERE ownerId=? ORDER BY createdAt DESC", (user["id"],))))


@router.post("/api/companies")
def create_company(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    if user.get("role") != "RECRUITER":
        raise ApiError("Recruiter access required.", 403)
    name = str(body.get("name", "")).strip()
    if len(name) < 2:
        raise ApiError("Check the company fields.", 400)
    with db() as connection:
        company_id = uid()
        insert(connection, "Company", {
            "id": company_id, "ownerId": user["id"], "name": name[:150],
            "description": body.get("description"), "website": body.get("website"),
            "verified": 0, "createdAt": now_ms(),
        })
        return ok(public(row(connection, "SELECT * FROM Company WHERE id=?", (company_id,))), 201)


@router.patch("/api/account")
def patch_account(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    values: dict[str, Any] = {}
    if "name" in body:
        name = str(body["name"]).strip()
        if len(name) < 2:
            raise ApiError("Check the account fields.", 400)
        values["name"] = name[:100]
    email_changed = False
    if "email" in body:
        email = str(body["email"]).strip().lower()
        if "@" not in email:
            raise ApiError("Check the account fields.", 400)
        with db() as connection:
            existing = row(connection, "SELECT id FROM User WHERE email=? AND id<>?", (email, user["id"]))
            if existing:
                raise ApiError("That email is already in use.", 409)
        values["email"] = email
        values["emailVerified"] = 0
        email_changed = True
    if "avatarUrl" in body:
        values["avatarUrl"] = body["avatarUrl"] or None
    values["updatedAt"] = now_ms()
    with db() as connection:
        update(connection, "User", values, "id=?", (user["id"],))
        fresh = row(connection, "SELECT id,name,email,avatarUrl,emailVerified FROM User WHERE id=?", (user["id"],))
        return ok(public(fresh))


@router.post("/api/account/password")
def change_password(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    current = str(body.get("currentPassword", ""))
    new = str(body.get("newPassword", ""))
    if len(new) < 8:
        raise ApiError("New password must be at least 8 characters.", 400)
    with db() as connection:
        record = row(connection, "SELECT passwordHash FROM User WHERE id=?", (user["id"],))
        if not record or not verify_password(current, record["passwordHash"]):
            raise ApiError("Current password is incorrect.", 400)
        update(connection, "User", {"passwordHash": hash_password(new), "updatedAt": now_ms()}, "id=?", (user["id"],))
        remove(connection, "Session", "userId=?", (user["id"],))
        return ok({"message": "Password changed. Please sign in again."})


@router.delete("/api/account")
def delete_account(request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    user_id = user["id"]
    try:
        with db() as connection:
            if _table_exists(connection, "AiMessage"):
                remove(connection, "AiMessage", "userId=?", (user_id,))
            if _table_exists(connection, "AiConversation"):
                remove(connection, "AiConversation", "userId=?", (user_id,))
            authored_tables = ("Commit", "Issue", "IssueComment", "PullRequest", "PRComment", "Comment")
            needs_placeholder = any(
                connection.execute(f'SELECT 1 FROM "{table}" WHERE authorId=? LIMIT 1', (user_id,)).fetchone()
                for table in authored_tables
            )
            if needs_placeholder:
                placeholder_id = uid()
                insert(connection, "User", {
                    "id": placeholder_id,
                    "email": f"deleted-{random_token()}@devsphere.local",
                    "name": "Deleted User",
                    "passwordHash": hash_password(random_token()),
                    "role": "DEVELOPER",
                    "emailVerified": 1,
                    "onboarded": 1,
                    "createdAt": now_ms(),
                    "updatedAt": now_ms(),
                })
                for table in authored_tables:
                    update(connection, table, {"authorId": placeholder_id}, "authorId=?", (user_id,))
            update(connection, "Issue", {"assigneeId": None}, "assigneeId=?", (user_id,))
            update(connection, "CodingProblem", {"createdById": None}, "createdById=?", (user_id,))
            for table, column in [
                ("Commit", "repositoryId"), ("Branch", "repositoryId"), ("RepoFile", "repositoryId"),
                ("Issue", "repositoryId"), ("PullRequest", "repositoryId"),
            ]:
                remove(connection, table, f"{column} IN (SELECT id FROM Repository WHERE ownerId=?)", (user_id,))
            remove(connection, "Repository", "ownerId=?", (user_id,))
            for table, where, params in [
                ("ProjectFile", "projectId IN (SELECT id FROM Project WHERE userId=?)", (user_id,)),
                ("Project", "userId=?", (user_id,)),
                ("Job", "recruiterId=?", (user_id,)),
                ("Company", "ownerId=?", (user_id,)),
                ("Application", "applicantId=?", (user_id,)),
                ("Submission", "userId=?", (user_id,)),
                ("Post", "authorId=?", (user_id,)),
                ("Like", "userId=?", (user_id,)),
                ("Save", "userId=?", (user_id,)),
                ("Follow", "followerId=? OR followingId=?", (user_id, user_id)),
                ("Connection", "requesterId=? OR receiverId=?", (user_id, user_id)),
                ("UserProgress", "userId=?", (user_id,)),
                ("UserRoadmap", "userId=?", (user_id,)),
                ("LearningGoal", "userId=?", (user_id,)),
                ("Achievement", "userId=?", (user_id,)),
                ("MediaAsset", "userId=?", (user_id,)),
                ("Notification", "userId=?", (user_id,)),
                ("NotificationPreference", "userId=?", (user_id,)),
                ("VerificationToken", "userId=?", (user_id,)),
                ("Session", "userId=?", (user_id,)),
                ("Profile", "userId=?", (user_id,)),
            ]:
                remove(connection, table, where, params)
            remove(connection, "User", "id=?", (user_id,))
    except ApiError:
        raise
    except Exception as exc:
        raise ApiError("Account cannot be deleted because some linked content is still referencing it.", 409) from exc
    response = ok({"deleted": True})
    response.delete_cookie("devsphere_session", path="/")
    return response


@router.get("/api/profile")
def get_profile(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        profile = row(connection, "SELECT * FROM Profile WHERE userId=?", (user["id"],))
        if not profile:
            insert(connection, "Profile", {"id": uid(), "userId": user["id"], "isPublic": 1, "updatedAt": now_ms()})
            profile = row(connection, "SELECT * FROM Profile WHERE userId=?", (user["id"],))
        full_user = row(connection, "SELECT * FROM User WHERE id=?", (user["id"],))
        goals = rows(connection, "SELECT * FROM LearningGoal WHERE userId=? ORDER BY createdAt DESC", (user["id"],))
        achievements = rows(connection, "SELECT * FROM Achievement WHERE userId=? ORDER BY earnedAt DESC", (user["id"],))
        media = rows(connection, "SELECT * FROM MediaAsset WHERE userId=? ORDER BY createdAt DESC", (user["id"],))
        counts = {
            "submissions": connection.execute("SELECT COUNT(*) FROM Submission WHERE userId=?", (user["id"],)).fetchone()[0],
            "projects": connection.execute("SELECT COUNT(*) FROM Project WHERE userId=?", (user["id"],)).fetchone()[0],
            "repositories": connection.execute("SELECT COUNT(*) FROM Repository WHERE ownerId=?", (user["id"],)).fetchone()[0],
            "posts": connection.execute("SELECT COUNT(*) FROM Post WHERE authorId=?", (user["id"],)).fetchone()[0],
            "following": connection.execute("SELECT COUNT(*) FROM Follow WHERE followerId=?", (user["id"],)).fetchone()[0],
            "followers": connection.execute("SELECT COUNT(*) FROM Follow WHERE followingId=?", (user["id"],)).fetchone()[0],
        }
        return ok({
            "user": public_user(full_user),
            "profile": _profile_payload(profile),
            "goals": public(goals),
            "achievements": public(achievements),
            "media": public(media),
            "counts": counts,
        })


_PROFILE_TEXT_FIELDS = [
    "headline", "about", "location", "website", "github", "linkedin", "skills",
    "languages", "education", "experience", "certificates", "showcase",
]
_USER_TEXT_FIELDS = ["name", "skillLevel", "interests", "goals", "preferredLanguage", "careerGoal"]


@router.patch("/api/profile")
def patch_profile(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    allowed = {"BEGINNER", "INTERMEDIATE", "ADVANCED", ""}
    if "skillLevel" in body and body["skillLevel"] not in allowed:
        raise ApiError("Invalid profile data.", 400)
    with db() as connection:
        profile_values = {
            key: dumps(value) if key in _PROFILE_JSON_FIELDS and isinstance(value, (list, dict)) else value
            for key, value in body.items()
            if key in _PROFILE_TEXT_FIELDS
        }
        if "isPublic" in body:
            profile_values["isPublic"] = 1 if body["isPublic"] else 0
        if profile_values:
            profile_values["updatedAt"] = now_ms()
            if row(connection, "SELECT id FROM Profile WHERE userId=?", (user["id"],)):
                update(connection, "Profile", profile_values, "userId=?", (user["id"],))
            else:
                insert(connection, "Profile", {"id": uid(), "userId": user["id"], **profile_values})
        user_values = {key: body[key] for key in _USER_TEXT_FIELDS if key in body}
        if "avatarUrl" in body:
            user_values["avatarUrl"] = body["avatarUrl"] or None
        if user_values:
            user_values["updatedAt"] = now_ms()
            update(connection, "User", user_values, "id=?", (user["id"],))
        return ok({"saved": True})


@router.get("/api/profile/{user_id}")
def public_profile(user_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        target = row(connection, "SELECT id,name,avatarUrl,role,createdAt,skillLevel,interests,careerGoal FROM User WHERE id=?", (user_id,))
        if not target:
            raise ApiError("Developer not found.", 404)
        profile = row(connection, "SELECT * FROM Profile WHERE userId=?", (user_id,))
        if profile and not profile["isPublic"] and user_id != user["id"]:
            raise ApiError("This profile is private.", 403)
        achievements = rows(connection, "SELECT * FROM Achievement WHERE userId=? ORDER BY earnedAt DESC", (user_id,))
        repositories = rows(connection, "SELECT id,name,description FROM Repository WHERE ownerId=? AND visibility='PUBLIC' ORDER BY updatedAt DESC LIMIT 8", (user_id,))
        repositories = [
            {**dict(item), "_count": {"commits": connection.execute('SELECT COUNT(*) FROM "Commit" WHERE repositoryId=?', (item["id"],)).fetchone()[0]}}
            for item in repositories
        ]
        submissions = rows(connection, "SELECT * FROM Submission WHERE userId=? AND verdict='ACCEPTED' ORDER BY createdAt DESC LIMIT 8", (user_id,))
        submissions = [
            {**dict(item), "problem": dict(row(connection, "SELECT title,slug,difficulty FROM CodingProblem WHERE id=?", (item["problemId"],)) or {})}
            for item in submissions
        ]
        posts = rows(connection, "SELECT id,body,createdAt FROM Post WHERE authorId=? ORDER BY createdAt DESC LIMIT 8", (user_id,))
        media = rows(connection, "SELECT id,kind,title,url,mimeType,size,createdAt FROM MediaAsset WHERE userId=? ORDER BY createdAt DESC", (user_id,))
        counts = {
            "following": connection.execute("SELECT COUNT(*) FROM Follow WHERE followerId=?", (user_id,)).fetchone()[0],
            "followers": connection.execute("SELECT COUNT(*) FROM Follow WHERE followingId=?", (user_id,)).fetchone()[0],
        }
        return ok({
            "user": {**public(target), "profile": _profile_payload(profile)},
            "achievements": public(achievements),
            "repositories": public(repositories),
            "submissions": public(submissions),
            "posts": public(posts),
            "media": public(media),
            "counts": counts,
        })
