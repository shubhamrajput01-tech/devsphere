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
    notify,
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

router = APIRouter(tags=["social"])

POST_TYPES = {"post", "question", "achievement", "project", "article"}
_POST_TEXT_LIMITS = {
    "title": 160,
    "excerpt": 600,
    "link": 1000,
    "language": 40,
    "code": 6000,
    "issuer": 160,
    "earnedAt": 40,
    "proofUrl": 1000,
    "repoUrl": 1000,
    "liveUrl": 1000,
    "readTime": 40,
}
_POST_LIST_KEYS = ("tags", "tech")


def clean_post_content(body: dict[str, Any]) -> str | None:
    raw = body.get("content")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ApiError("Post details must be an object.", 400)
    content: dict[str, Any] = {}
    for key, limit in _POST_TEXT_LIMITS.items():
        value = str(raw.get(key) or "").strip()
        if value:
            content[key] = value[:limit]
    for key in _POST_LIST_KEYS:
        value = raw.get(key)
        if isinstance(value, list):
            items = [str(item).strip()[:40] for item in value if str(item).strip()]
            if items:
                content[key] = items[:8]
    media = raw.get("media")
    if isinstance(media, list):
        attachments = []
        for entry in media[:4]:
            if not isinstance(entry, dict):
                continue
            url = str(entry.get("url") or "").strip()[:1000]
            if not url:
                continue
            kind = "video" if str(entry.get("type") or "").lower() == "video" else "image"
            attachments.append({
                "url": url,
                "type": kind,
                "caption": str(entry.get("caption") or "").strip()[:240],
            })
        if attachments:
            content["media"] = attachments
    if not content:
        return None
    encoded = dumps(content)
    if len(encoded) > 24000:
        raise ApiError("Those post details are too large.", 400)
    return encoded


def post_content(item) -> dict[str, Any] | None:
    value = parse_json(item["content"], None) if item["content"] else None
    return value if isinstance(value, dict) else None


def author(connection, user_id: str) -> dict[str, Any]:
    found = row(connection, "SELECT id,name,avatarUrl,role FROM User WHERE id=?", (user_id,))
    return dict(found) if found else {"id": user_id, "name": "Developer", "avatarUrl": None, "role": "DEVELOPER"}


def comment_payload(connection, item) -> dict[str, Any]:
    return public({**dict(item), "author": author(connection, item["authorId"])})


def post_payload(connection, item, viewer_id: str) -> dict[str, Any]:
    problem = None
    if item["problemId"]:
        found = row(connection, "SELECT id,title,slug,difficulty FROM CodingProblem WHERE id=?", (item["problemId"],))
        problem = dict(found) if found else None
    comments = rows(connection, "SELECT * FROM Comment WHERE postId=? ORDER BY createdAt ASC LIMIT 5", (item["id"],))
    counts = {
        "comments": connection.execute("SELECT COUNT(*) FROM Comment WHERE postId=?", (item["id"],)).fetchone()[0],
        "likes": connection.execute("SELECT COUNT(*) FROM Like WHERE postId=?", (item["id"],)).fetchone()[0],
        "saves": connection.execute("SELECT COUNT(*) FROM Save WHERE postId=?", (item["id"],)).fetchone()[0],
    }
    liked = bool(row(connection, "SELECT id FROM Like WHERE postId=? AND userId=?", (item["id"], viewer_id)))
    saved = bool(row(connection, "SELECT id FROM Save WHERE postId=? AND userId=?", (item["id"], viewer_id)))
    payload = public({
        **dict(item),
        "author": author(connection, item["authorId"]),
        "problem": problem,
        "comments": [comment_payload(connection, comment) for comment in comments],
        "_count": counts,
        "liked": liked,
        "saved": saved,
    })
    payload["content"] = post_content(item)
    return payload


@router.get("/api/posts")
def list_posts(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        posts = rows(connection, "SELECT * FROM Post ORDER BY createdAt DESC LIMIT 60", ())
        return ok([post_payload(connection, item, user["id"]) for item in posts])


@router.post("/api/posts")
def create_post(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    text = str(body.get("body", "")).strip()
    post_type = str(body.get("type", "post")).lower()
    if not text or len(text) > 4000 or post_type not in POST_TYPES:
        raise ApiError("Write a post of at most 4000 characters.", 400)
    problem_id = body.get("problemId") or None
    content = clean_post_content(body)
    resource_url = str(body.get("resourceUrl") or "").strip()[:1000] or None
    with db() as connection:
        if problem_id and not row(connection, "SELECT id FROM CodingProblem WHERE id=?", (problem_id,)):
            raise ApiError("Problem not found.", 404)
        post_id = uid()
        insert(connection, "Post", {
            "id": post_id, "authorId": user["id"], "body": text,
            "type": post_type, "resourceUrl": resource_url,
            "content": content, "problemId": problem_id, "createdAt": now_ms(),
        })
        created = row(connection, "SELECT * FROM Post WHERE id=?", (post_id,))
        return ok(post_payload(connection, created, user["id"]), 201)


@router.patch("/api/posts/{post_id}")
def patch_post(post_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    text = str(body.get("body", "")).strip()
    if not text or len(text) > 4000:
        raise ApiError("Write a post of at most 4000 characters.", 400)
    with db() as connection:
        post = row(connection, "SELECT id,authorId FROM Post WHERE id=?", (post_id,))
        if not post:
            raise ApiError("Post not found.", 404)
        if post["authorId"] != user["id"]:
            raise ApiError("You cannot edit this post.", 403)
        update(connection, "Post", {"body": text}, "id=?", (post_id,))
        return ok(public(row(connection, "SELECT * FROM Post WHERE id=?", (post_id,))))


@router.delete("/api/posts/{post_id}")
def delete_post(post_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        post = row(connection, "SELECT id,authorId FROM Post WHERE id=?", (post_id,))
        if not post:
            raise ApiError("Post not found.", 404)
        if post["authorId"] != user["id"]:
            raise ApiError("You cannot delete this post.", 403)
        remove(connection, "Post", "id=?", (post_id,))
        return ok({"deleted": True})


@router.post("/api/posts/{post_id}/interactions")
def interact(post_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    action = str(body.get("action", "")).upper()
    with db() as connection:
        post = row(connection, "SELECT id,authorId FROM Post WHERE id=?", (post_id,))
        if not post:
            raise ApiError("Post not found.", 404)
        existing = row(connection, "SELECT id FROM Like WHERE postId=? AND userId=?", (post_id, user["id"]))
        if action == "LIKE":
            if not existing:
                insert(connection, "Like", {"id": uid(), "postId": post_id, "userId": user["id"], "createdAt": now_ms()})
            if post["authorId"] != user["id"]:
                notify(connection, post["authorId"], "LIKE", "Someone liked your post", None, "/community")
            return ok({"liked": True})
        if action == "UNLIKE":
            remove(connection, "Like", "postId=? AND userId=?", (post_id, user["id"]))
            return ok({"liked": False})
        if action == "SAVE":
            if not row(connection, "SELECT id FROM Save WHERE postId=? AND userId=?", (post_id, user["id"])):
                insert(connection, "Save", {"id": uid(), "postId": post_id, "userId": user["id"], "createdAt": now_ms()})
            return ok({"saved": True})
        if action == "UNSAVE":
            remove(connection, "Save", "postId=? AND userId=?", (post_id, user["id"]))
            return ok({"saved": False})
        if action == "COMMENT":
            text = str(body.get("body", "")).strip()
            if not text or len(text) > 2000:
                raise ApiError("Write a comment of at most 2000 characters.", 400)
            comment_id = uid()
            insert(connection, "Comment", {
                "id": comment_id, "postId": post_id, "authorId": user["id"],
                "body": text, "createdAt": now_ms(),
            })
            if post["authorId"] != user["id"]:
                notify(connection, post["authorId"], "COMMENT", "New comment on your post", text[:120], "/community")
            return ok(comment_payload(connection, row(connection, "SELECT * FROM Comment WHERE id=?", (comment_id,))), 201)
        raise ApiError("Invalid interaction.", 400)


def connection_status(connection, viewer_id: str, target_id: str) -> str | None:
    outgoing = row(connection, "SELECT status FROM Connection WHERE requesterId=? AND receiverId=?", (viewer_id, target_id))
    if outgoing:
        return f"{outgoing['status']}:sent"
    incoming = row(connection, "SELECT status FROM Connection WHERE requesterId=? AND receiverId=?", (target_id, viewer_id))
    if incoming:
        return f"{incoming['status']}:received"
    return None


def words(*values: Any) -> set[str]:
    result: set[str] = set()
    for value in values:
        for part in str(value or "").replace(",", " ").replace("|", " ").replace(";", " ").split():
            cleaned = part.strip(".;:-()[]{}").lower()
            if len(cleaned) > 2:
                result.add(cleaned)
    return result


@router.get("/api/network")
def network(request: Request) -> JSONResponse:
    user = current_user(request)
    me = user["id"]
    with db() as connection:
        own_user = row(connection, "SELECT interests,careerGoal FROM User WHERE id=?", (me,))
        own_profile = row(connection, "SELECT headline,skills FROM Profile WHERE userId=?", (me,))
        own_words = words(
            own_profile["skills"] if own_profile else None,
            own_profile["headline"] if own_profile else None,
            own_user["interests"] if own_user else None,
            own_user["careerGoal"] if own_user else None,
        )

        all_connections = rows(connection, "SELECT requesterId,receiverId FROM Connection WHERE status='ACCEPTED'", ())
        adjacency: dict[str, set[str]] = {}
        for item in all_connections:
            adjacency.setdefault(item["requesterId"], set()).add(item["receiverId"])
            adjacency.setdefault(item["receiverId"], set()).add(item["requesterId"])
        connection_ids = adjacency.get(me, set())

        def mutual_with(target_id: str) -> int:
            return len(adjacency.get(me, set()) & adjacency.get(target_id, set()))

        connection_details = []
        if connection_ids:
            placeholders = ",".join("?" for _ in connection_ids)
            connection_details = rows(connection, f"""
                SELECT u.id,u.name,u.role,u.avatarUrl,p.headline,p.skills
                FROM User u LEFT JOIN Profile p ON p.userId=u.id
                WHERE u.id IN ({placeholders}) ORDER BY u.name ASC
            """, tuple(connection_ids))
        friends = [{
            **dict(item),
            "mutual": mutual_with(item["id"]),
            "followed": bool(row(connection, "SELECT id FROM Follow WHERE followerId=? AND followingId=?", (me, item["id"]))),
            "posts": connection.execute("SELECT COUNT(*) FROM Post WHERE authorId=?", (item["id"],)).fetchone()[0],
        } for item in connection_details]

        invitations = [{
            **dict(item),
            "mutual": mutual_with(item["id"]),
        } for item in rows(connection, """
            SELECT u.id,u.name,u.role,u.avatarUrl,p.headline,p.skills,c.createdAt
            FROM Connection c JOIN User u ON u.id=c.requesterId
            LEFT JOIN Profile p ON p.userId=u.id
            WHERE c.receiverId=? AND c.status='PENDING' ORDER BY c.createdAt DESC LIMIT 20
        """, (me,))]

        candidates = rows(connection, """
            SELECT u.id,u.name,u.role,u.avatarUrl,p.headline,p.skills,p.languages
            FROM User u LEFT JOIN Profile p ON p.userId=u.id
            WHERE u.id<>? ORDER BY u.name ASC LIMIT 60
        """, (me,))
        suggestions = []
        for item in candidates:
            if item["id"] in connection_ids:
                continue
            status = connection_status(connection, me, item["id"])
            if status and status.startswith("PENDING"):
                continue
            shared = sorted(own_words & words(item["skills"], item["headline"], item["languages"]))
            suggestions.append({
                **dict(item),
                "shared": shared[:5],
                "mutual": mutual_with(item["id"]),
                "connectionStatus": status,
                "followed": bool(row(connection, "SELECT id FROM Follow WHERE followerId=? AND followingId=?", (me, item["id"]))),
            })
        suggestions.sort(key=lambda item: (-len(item["shared"]), -item["mutual"], item["name"]))

        activity_ids = [me, *connection_ids]
        placeholders = ",".join("?" for _ in activity_ids)
        activity_posts = rows(connection, f"""
            SELECT * FROM Post WHERE authorId IN ({placeholders})
            ORDER BY createdAt DESC LIMIT 12
        """, tuple(activity_ids))
        activity = [post_payload(connection, item, me) for item in activity_posts]

        jobs = rows(connection, """
            SELECT j.*,c.name AS companyName,c.verified AS companyVerified
            FROM Job j LEFT JOIN Company c ON c.id=j.companyId
            WHERE j.status='OPEN' ORDER BY j.createdAt DESC LIMIT 60
        """, ())
        scored_jobs = []
        for item in jobs:
            matched = sorted(own_words & words(item["skills"], item["title"], item["description"]))
            scored_jobs.append((len(matched), dict(item), matched))
        scored_jobs.sort(key=lambda item: (-item[0], -item[1]["createdAt"]))
        opportunities = [{
            **item[1],
            "matches": item[2][:6],
            "applied": bool(row(connection, "SELECT id FROM Application WHERE jobId=? AND applicantId=?", (item[1]["id"], me))),
        } for item in scored_jobs[:6]]

        offers = [{
            **dict(item),
            "company": dict(row(connection, "SELECT id,name,verified FROM Company WHERE id=?", (item["companyId"],)) or {}) if item["companyId"] else None,
        } for item in rows(connection, """
            SELECT a.id,a.status,a.createdAt,j.id AS jobId,j.title,j.type,j.location,j.salary,j.companyId
            FROM Application a JOIN Job j ON j.id=a.jobId
            WHERE a.applicantId=? AND a.status IN ('SHORTLISTED','HIRED')
            ORDER BY a.createdAt DESC LIMIT 10
        """, (me,))]

        events = rows(connection, "SELECT * FROM Event WHERE startsAt>=? ORDER BY startsAt ASC LIMIT 4", (now_ms(),))
        return ok(public({
            "friends": friends,
            "invitations": invitations,
            "suggestions": suggestions[:8],
            "activity": activity,
            "opportunities": opportunities,
            "offers": offers,
            "events": events,
        }))


def people_list(request: Request) -> JSONResponse:
    user = current_user(request)
    query = request.query_params.get("q", "").strip()
    pattern = f"%{query}%"
    with db() as connection:
        people_rows = rows(connection, """
            SELECT u.id,u.name,u.role,u.avatarUrl,p.headline,p.skills,p.github
            FROM User u LEFT JOIN Profile p ON p.userId=u.id
            WHERE u.id<>? AND (u.name LIKE ? OR p.headline LIKE ? OR p.skills LIKE ?)
            ORDER BY u.name ASC LIMIT 30
        """, (user["id"], pattern, pattern, pattern))
        result = []
        for item in people_rows:
            result.append({
                "id": item["id"], "name": item["name"], "role": item["role"], "avatarUrl": item["avatarUrl"],
                "profile": {"headline": item["headline"], "skills": item["skills"], "github": item["github"]},
                "_count": {
                    "following": connection.execute("SELECT COUNT(*) FROM Follow WHERE followerId=?", (item["id"],)).fetchone()[0],
                    "followers": connection.execute("SELECT COUNT(*) FROM Follow WHERE followingId=?", (item["id"],)).fetchone()[0],
                    "submissions": connection.execute("SELECT COUNT(*) FROM Submission WHERE userId=?", (item["id"],)).fetchone()[0],
                },
                "followed": bool(row(connection, "SELECT id FROM Follow WHERE followerId=? AND followingId=?", (user["id"], item["id"]))),
                "connectionStatus": connection_status(connection, user["id"], item["id"]),
            })
        return ok(result)


@router.get("/api/people")
def list_people(request: Request) -> JSONResponse:
    return people_list(request)


@router.get("/api/people/{user_id}")
def people(user_id: str, request: Request) -> JSONResponse:
    return people_list(request)


@router.post("/api/people/{user_id}")
def act_on_person(user_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    action = str(body.get("action", "")).upper()
    if user_id == user["id"]:
        raise ApiError("You cannot do that to yourself.", 400)
    with db() as connection:
        target = row(connection, "SELECT id FROM User WHERE id=?", (user_id,))
        if not target:
            raise ApiError("Developer not found.", 404)
        if action == "FOLLOW":
            if not row(connection, "SELECT id FROM Follow WHERE followerId=? AND followingId=?", (user["id"], user_id)):
                insert(connection, "Follow", {"id": uid(), "followerId": user["id"], "followingId": user_id, "createdAt": now_ms()})
            notify(connection, user_id, "FOLLOW", "New follower", None, "/community")
            return ok({"followed": True}, 201)
        if action == "UNFOLLOW":
            remove(connection, "Follow", "followerId=? AND followingId=?", (user["id"], user_id))
            return ok({"followed": False})
        if action == "CONNECT":
            existing = row(connection, "SELECT id FROM Connection WHERE requesterId=? AND receiverId=?", (user["id"], user_id))
            if existing:
                update(connection, "Connection", {"status": "PENDING"}, "id=?", (existing["id"],))
            else:
                insert(connection, "Connection", {"id": uid(), "requesterId": user["id"], "receiverId": user_id, "status": "PENDING", "createdAt": now_ms()})
            notify(connection, user_id, "CONNECTION", "Connection request", None, "/community")
            return ok({"connectionStatus": "PENDING:sent"}, 201)
        if action == "ACCEPT":
            incoming = row(connection, "SELECT id FROM Connection WHERE requesterId=? AND receiverId=? AND status='PENDING'", (user_id, user["id"]))
            if not incoming:
                raise ApiError("Connection request not found.", 404)
            update(connection, "Connection", {"status": "ACCEPTED"}, "id=?", (incoming["id"],))
            notify(connection, user_id, "CONNECTION", "Connection accepted", None, "/community")
            return ok({"connectionStatus": "ACCEPTED:received"})
        if action == "REJECT":
            incoming = row(connection, "SELECT id FROM Connection WHERE requesterId=? AND receiverId=? AND status='PENDING'", (user_id, user["id"]))
            if not incoming:
                raise ApiError("Connection request not found.", 404)
            remove(connection, "Connection", "id=?", (incoming["id"],))
            return ok({"connectionStatus": None})
        if action == "CANCEL":
            outgoing = row(connection, "SELECT id FROM Connection WHERE requesterId=? AND receiverId=?", (user["id"], user_id))
            if not outgoing:
                raise ApiError("Connection request not found.", 404)
            remove(connection, "Connection", "id=?", (outgoing["id"],))
            return ok({"connectionStatus": None})
        raise ApiError("Invalid action.", 400)
