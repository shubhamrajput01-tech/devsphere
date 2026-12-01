from __future__ import annotations

import ast
import json
import math
import operator
import os
import re
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse, StreamingResponse

from .. import ai_service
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
    rate_limit,
    remove,
    row,
    rows,
    uid,
    update,
)
from ..executor import language_info, remote_configured, run_code
from ..recommend import recommend

router = APIRouter(tags=["platform"])


def day_key(timestamp: Any) -> str:
    if isinstance(timestamp, (int, float)):
        return datetime.fromtimestamp(timestamp / 1000, timezone.utc).date().isoformat()
    return str(timestamp)[:10]


@router.get("/api/dashboard")
def dashboard(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        submissions = rows(connection, "SELECT createdAt,verdict,language,problemId FROM Submission WHERE userId=? ORDER BY createdAt DESC", (user["id"],))
        projects = rows(connection, "SELECT * FROM Project WHERE userId=? ORDER BY updatedAt DESC LIMIT 5", (user["id"],))
        repositories = rows(connection, "SELECT * FROM Repository WHERE ownerId=? ORDER BY updatedAt DESC LIMIT 5", (user["id"],))
        repositories = [
            {**dict(item), "_count": {
                "commits": connection.execute('SELECT COUNT(*) FROM "Commit" WHERE repositoryId=?', (item["id"],)).fetchone()[0],
                "issues": connection.execute("SELECT COUNT(*) FROM Issue WHERE repositoryId=?", (item["id"],)).fetchone()[0],
            }}
            for item in repositories
        ]
        roadmaps = rows(connection, "SELECT * FROM UserRoadmap WHERE userId=?", (user["id"],))
        goals = rows(connection, "SELECT * FROM LearningGoal WHERE userId=? AND completed=0 LIMIT 3", (user["id"],))
        following = rows(connection, "SELECT followingId FROM Follow WHERE followerId=?", (user["id"],))
        events = rows(connection, "SELECT * FROM Event WHERE startsAt>=? ORDER BY startsAt ASC LIMIT 3", (now_ms(),))
        profile = row(connection, "SELECT * FROM Profile WHERE userId=?", (user["id"],))
        completed = rows(connection, "SELECT lessonId,roadmapId FROM UserProgress WHERE userId=?", (user["id"],))
        completed_by_roadmap = Counter(item["roadmapId"] for item in completed)
        completed_ids = {item["lessonId"] for item in completed}

        progress = []
        for enrollment in roadmaps:
            roadmap = row(connection, "SELECT * FROM Roadmap WHERE id=?", (enrollment["roadmapId"],))
            if not roadmap:
                continue
            lessons = rows(connection, "SELECT id,title,roadmapId,\"order\" FROM Lesson WHERE roadmapId=? ORDER BY \"order\" ASC", (roadmap["id"],))
            next_lesson = next((item for item in lessons if item["id"] not in completed_ids), None)
            progress.append({
                "id": roadmap["id"], "slug": roadmap["slug"], "title": roadmap["title"],
                "color": roadmap["color"], "completed": completed_by_roadmap.get(roadmap["id"], 0),
                "total": len(lessons),
                "nextLesson": {"id": next_lesson["id"], "title": next_lesson["title"]} if next_lesson else None,
            })

        accepted = sum(1 for item in submissions if item["verdict"] == "ACCEPTED")
        solved = len({item["problemId"] for item in submissions if item["verdict"] == "ACCEPTED"})
        activity = Counter(day_key(item["createdAt"]) for item in submissions)
        today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        heatmap = [
            {"date": (today - timedelta(days=offset)).date().isoformat(),
             "count": activity.get((today - timedelta(days=offset)).date().isoformat(), 0)}
            for offset in range(363, -1, -1)
        ]
        streak = 0
        cursor = today
        if cursor.date().isoformat() not in activity:
            cursor -= timedelta(days=1)
        while cursor.date().isoformat() in activity:
            streak += 1
            cursor -= timedelta(days=1)
        languages = Counter(item["language"] for item in submissions)
        followed_ids = [item["followingId"] for item in following]
        if followed_ids:
            placeholders = ",".join("?" for _ in followed_ids)
            feed_rows = rows(connection, f"SELECT * FROM Post WHERE authorId IN ({placeholders}) ORDER BY createdAt DESC LIMIT 5", tuple(followed_ids))
        else:
            feed_rows = []
        feed = []
        for item in feed_rows:
            author = row(connection, "SELECT id,name,avatarUrl FROM User WHERE id=?", (item["authorId"],))
            profile_row = row(connection, "SELECT headline FROM Profile WHERE userId=?", (item["authorId"],))
            feed.append({
                **dict(item),
                "author": {**(dict(author) if author else {}), "profile": dict(profile_row) if profile_row else None},
                "_count": {
                    "likes": connection.execute("SELECT COUNT(*) FROM Like WHERE postId=?", (item["id"],)).fetchone()[0],
                    "comments": connection.execute("SELECT COUNT(*) FROM Comment WHERE postId=?", (item["id"],)).fetchone()[0],
                },
            })
        daily = row(connection, "SELECT slug,title,difficulty,topics FROM CodingProblem WHERE isDaily=1 LIMIT 1", ())
        achievements = rows(connection, "SELECT * FROM Achievement WHERE userId=? ORDER BY earnedAt DESC LIMIT 5", (user["id"],))
        return ok({
            "user": {key: user.get(key) for key in ["name", "role", "careerGoal", "skillLevel", "goals", "preferredLanguage", "emailVerified"]},
            "profile": {"headline": profile["headline"], "skills": parse_json(profile["skills"], [])} if profile else None,
            "stats": {
                "solved": solved,
                "submissions": len(submissions),
                "streak": streak,
                "accuracy": round((accepted / len(submissions)) * 100) if submissions else 0,
                "languages": [{"language": key, "count": value} for key, value in languages.most_common()],
            },
            "projects": public(projects),
            "repositories": public(repositories),
            "progress": progress,
            "goals": public(goals),
            "feed": public(feed),
            "events": public(events),
            "recommendations": recommend(user["id"], 4),
            "daily": {**dict(daily), "topics": parse_json(daily["topics"], [])} if daily else None,
            "achievements": public(achievements),
            "heatmap": heatmap,
        })


@router.get("/api/questions")
def question_feed(request: Request) -> JSONResponse:
    user = current_user(request)
    query = request.query_params.get("q", "").strip()
    level = request.query_params.get("level", "ALL").upper()
    source = request.query_params.get("source", "ALL").upper()
    topic = request.query_params.get("topic", "").strip()
    try:
        limit = min(max(int(request.query_params.get("limit", "24")), 1), 60)
    except ValueError:
        limit = 24

    pattern = f"%{query}%"
    topic_pattern = f"%{topic}%"
    result: list[dict[str, Any]] = []

    def split_topics(value: Any) -> list[str]:
        parsed = parse_json(value, [])
        if isinstance(parsed, list):
            return [str(item).strip() for item in parsed if str(item).strip()]
        return [item.strip() for item in str(value or "").split(",") if item.strip()]

    with db() as connection:
        if source in ("ALL", "PROBLEM"):
            clauses = []
            params: list[Any] = []
            if query:
                clauses.append("(title LIKE ? OR topics LIKE ? OR statement LIKE ?)")
                params.extend([pattern, pattern, pattern])
            if topic:
                clauses.append("topics LIKE ?")
                params.append(topic_pattern)
            if level != "ALL":
                clauses.append("difficulty = ?")
                params.append(level)
            where = " AND ".join(clauses) if clauses else "1=1"
            problems = rows(connection, f"""
                SELECT slug,title,difficulty,topics,points,createdAt
                FROM CodingProblem WHERE {where}
                ORDER BY createdAt DESC LIMIT ?
            """, (*params, limit))
            result.extend([{
                "id": f"problem:{item['slug']}",
                "title": item["title"],
                "excerpt": (item["topics"] or "").replace(",", " · "),
                "level": item["difficulty"],
                "topics": split_topics(item["topics"]),
                "points": item["points"],
                "source": "Curated problem",
                "author": "DevSphere",
                "href": f"/practice/{item['slug']}",
                "createdAt": item["createdAt"],
                "answers": None,
            } for item in problems])

        if source in ("ALL", "STUDENT"):
            clauses = ["p.type IN ('question','discussion')"]
            params = []
            if query:
                clauses.append("(p.body LIKE ? OR u.name LIKE ? OR cp.title LIKE ? OR cp.topics LIKE ?)")
                params.extend([pattern, pattern, pattern, pattern])
            if topic:
                clauses.append("(p.body LIKE ? OR cp.topics LIKE ?)")
                params.extend([topic_pattern, topic_pattern])
            if level != "ALL":
                clauses.append("(cp.difficulty = ? OR cp.id IS NULL)")
                params.append(level)
            where = " AND ".join(clauses)
            posts = rows(connection, f"""
                SELECT p.id,p.body,p.type,p.createdAt,u.name AS author,
                       cp.title AS problemTitle,cp.difficulty AS problemDifficulty,
                       cp.slug AS problemSlug,cp.topics AS problemTopics,
                       (SELECT COUNT(*) FROM Comment c WHERE c.postId=p.id) AS answerCount
                FROM Post p
                JOIN User u ON u.id=p.authorId
                LEFT JOIN CodingProblem cp ON cp.id=p.problemId
                WHERE {where}
                ORDER BY p.createdAt DESC LIMIT ?
            """, (*params, limit))
            result.extend([{
                "id": f"post:{item['id']}",
                "title": item["problemTitle"] or "Student question",
                "excerpt": item["body"],
                "level": item["problemDifficulty"] or "COMMUNITY",
                "topics": split_topics(item["problemTopics"]),
                "points": None,
                "source": "Student query" if item["type"] == "question" else "Discussion",
                "author": item["author"],
                "href": item["problemSlug"] and f"/practice/{item['problemSlug']}?discuss={item['id']}" or f"/help?focus={item['id']}",
                "createdAt": item["createdAt"],
                "answers": item["answerCount"],
            } for item in posts])

    result.sort(key=lambda item: item["createdAt"] or "", reverse=True)
    return ok({
        "questions": result[:limit * 2],
        "total": len(result),
        "serverTime": int(time.time() * 1000),
    })


@router.get("/api/search")
def search(request: Request) -> JSONResponse:
    user = current_user(request)
    query = request.query_params.get("q", "").strip()
    if len(query) < 2:
        return ok([])
    pattern = f"%{query}%"
    with db() as connection:
        problems = rows(connection, "SELECT slug,title,difficulty FROM CodingProblem WHERE title LIKE ? OR topics LIKE ? LIMIT 6", (pattern, pattern))
        repositories = rows(connection, """
            SELECT id,name FROM Repository WHERE (ownerId=? OR visibility='PUBLIC')
            AND (name LIKE ? OR description LIKE ?) LIMIT 6
        """, (user["id"], pattern, pattern))
        developers = rows(connection, """
            SELECT u.id,u.name FROM User u LEFT JOIN Profile p ON p.userId=u.id
            WHERE u.id<>? AND (u.name LIKE ? OR u.email LIKE ? OR (p.isPublic=1 AND p.headline LIKE ?)) LIMIT 6
        """, (user["id"], pattern, pattern, pattern))
        jobs = rows(connection, "SELECT id,title FROM Job WHERE status='OPEN' AND (title LIKE ? OR description LIKE ? OR skills LIKE ?) LIMIT 6", (pattern, pattern, pattern))
        questions = rows(connection, """
            SELECT p.id,p.body,p.type,cp.title AS problemTitle,cp.difficulty AS level
            FROM Post p LEFT JOIN CodingProblem cp ON cp.id=p.problemId
            WHERE p.type IN ('question','discussion')
            AND (p.body LIKE ? OR cp.title LIKE ? OR cp.topics LIKE ?) LIMIT 6
        """, (pattern, pattern, pattern))
        return ok([
            *[{"label": f"[{item['difficulty']}] {item['title']}", "href": f"/practice/{item['slug']}", "group": "Question"} for item in problems],
            *[{"label": (item["problemTitle"] or "Student question") + " · " + item["body"][:52], "href": f"/help?focus={item['id']}", "group": "Student question"} for item in questions],
            *[{"label": item["name"], "href": f"/repositories/{item['id']}", "group": "Repository"} for item in repositories],
            *[{"label": item["name"], "href": f"/profile/{item['id']}", "group": "Developer"} for item in developers],
            *[{"label": item["title"], "href": f"/jobs?job={item['id']}", "group": "Opportunity"} for item in jobs],
        ])


@router.get("/api/projects")
def list_projects(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        projects = rows(connection, "SELECT * FROM Project WHERE userId=? ORDER BY updatedAt DESC", (user["id"],))
        result = [project_with_files(connection, item["id"]) for item in projects]
        return ok(public(result))


@router.post("/api/projects")
def create_project(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    name = str(body.get("name", "")).strip()
    language = str(body.get("language", "javascript"))
    if not name or len(name) > 80:
        raise ApiError("Check the project name and language.", 400)
    with db() as connection:
        project_id = uid()
        insert(connection, "Project", {
            "id": project_id, "userId": user["id"], "name": name[:80],
            "language": language, "description": body.get("description"),
            "createdAt": now_ms(), "updatedAt": now_ms(),
        })
        files = body.get("files") or [{"path": f"main{language_info(language)['extension']}", "content": "", "language": language}]
        for file in files:
            insert(connection, "ProjectFile", {
                "id": uid(), "projectId": project_id, "path": str(file.get("path", ""))[:300],
                "content": str(file.get("content", "")), "language": str(file.get("language", language)),
                "updatedAt": now_ms(),
            })
        return ok(project_with_files(connection, project_id), 201)


def project_with_files(connection, project_id: str) -> dict[str, Any]:
    project = row(connection, "SELECT * FROM Project WHERE id=?", (project_id,))
    files = rows(connection, "SELECT * FROM ProjectFile WHERE projectId=? ORDER BY path", (project_id,))
    return public({**dict(project), "files": [dict(item) for item in files]})


@router.get("/api/projects/{project_id}")
def get_project(project_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        project = row(connection, "SELECT * FROM Project WHERE id=? AND userId=?", (project_id, user["id"]))
        if not project:
            raise ApiError("Project not found.", 404)
        return ok(project_with_files(connection, project_id))


@router.patch("/api/projects/{project_id}")
def patch_project(project_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        project = row(connection, "SELECT * FROM Project WHERE id=? AND userId=?", (project_id, user["id"]))
        if not project:
            raise ApiError("Project not found.", 404)
        values: dict[str, Any] = {}
        for key in ["name", "language", "description"]:
            if key in body:
                values[key] = body[key]
        if "files" in body and isinstance(body["files"], list):
            for file in body["files"]:
                path = str(file.get("path", ""))
                existing = row(connection, "SELECT id FROM ProjectFile WHERE projectId=? AND path=?", (project_id, path))
                if existing:
                    update(connection, "ProjectFile", {"content": file.get("content", ""), "language": file.get("language", "javascript"), "updatedAt": now_ms()}, "id=?", (existing["id"],))
                else:
                    insert(connection, "ProjectFile", {"id": uid(), "projectId": project_id, "path": path, "content": file.get("content", ""), "language": file.get("language", "javascript"), "updatedAt": now_ms()})
            paths = [str(file.get("path", "")) for file in body["files"]]
            placeholders = ",".join("?" for _ in paths) or "NULL"
            remove(connection, "ProjectFile", f"projectId=? AND path NOT IN ({placeholders})", (project_id, *paths))
            values["updatedAt"] = now_ms()
        update(connection, "Project", values, "id=?", (project_id,))
        return ok(project_with_files(connection, project_id))


@router.delete("/api/projects/{project_id}")
def delete_project(project_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        project = row(connection, "SELECT id FROM Project WHERE id=? AND userId=?", (project_id, user["id"]))
        if not project:
            raise ApiError("Project not found.", 404)
        remove(connection, "Project", "id=?", (project_id,))
        return ok({"deleted": True})


@router.get("/api/problems")
def list_problems(request: Request) -> JSONResponse:
    user = current_user(request)
    params = request.query_params
    difficulty = params.get("difficulty")
    topic = params.get("topic")
    query = params.get("q")
    status = params.get("status")
    try:
        page = max(1, int(params.get("page", "1") or 1))
        page_size = min(200, max(1, int(params.get("pageSize", "50") or 50)))
    except ValueError:
        page, page_size = 1, 50
    with db() as connection:
        solved_rows = rows(connection, "SELECT problemId FROM Submission WHERE userId=? AND verdict='ACCEPTED'", (user["id"],))
        solved_ids = {item["problemId"] for item in solved_rows}
        filters: list[str] = []
        values: list[Any] = []
        if difficulty:
            filters.append("difficulty=?")
            values.append(difficulty)
        if topic:
            filters.append("topics LIKE ?")
            values.append(f"%{topic}%")
        if query:
            filters.append("(title LIKE ? OR topics LIKE ?)")
            values.extend([f"%{query}%", f"%{query}%"])
        if status == "solved":
            filters.append("id IN (%s)" % (",".join("?" for _ in solved_ids) or "NULL"))
            values.extend(solved_ids)
        elif status == "unsolved":
            filters.append("id NOT IN (%s)" % (",".join("?" for _ in solved_ids) or "NULL"))
            values.extend(solved_ids)
        where_sql = "WHERE 1=1" + ("".join(f" AND {item}" for item in filters))
        total = connection.execute(f"SELECT COUNT(*) FROM CodingProblem {where_sql}", tuple(values)).fetchone()[0]
        page_values = [*values, page_size, (page - 1) * page_size]
        problems = rows(connection, f"SELECT * FROM CodingProblem {where_sql} ORDER BY createdAt ASC LIMIT ? OFFSET ?", tuple(page_values))
        ordered = rows(connection, "SELECT id,slug,title,difficulty,topics,isDaily FROM CodingProblem ORDER BY createdAt ASC", ())
        numbers = {item["id"]: index + 1 for index, item in enumerate(ordered)}
        topics = sorted({topic for item in ordered for topic in parse_json(item["topics"], [])})
        result = []
        for item in problems:
            count = connection.execute("SELECT COUNT(*) FROM Submission WHERE problemId=?", (item["id"],)).fetchone()[0]
            result.append({
                "id": item["id"], "slug": item["slug"], "title": item["title"],
                "number": numbers.get(item["id"], 0),
                "difficulty": item["difficulty"], "topics": parse_json(item["topics"], []),
                "points": item["points"], "isDaily": bool(item["isDaily"]),
                "solved": item["id"] in solved_ids, "submissions": count,
            })
        topic_groups = []
        for topic in topics:
            topic_problems = [item for item in ordered if topic in parse_json(item["topics"], [])]
            topic_groups.append({
                "name": topic,
                "total": len(topic_problems),
                "solved": sum(1 for item in topic_problems if item["id"] in solved_ids),
                "byDifficulty": {
                    difficulty: sum(1 for item in topic_problems if item["difficulty"] == difficulty)
                    for difficulty in ("EASY", "MEDIUM", "HARD")
                },
                "sample": [
                    {
                        "slug": item["slug"], "title": item["title"],
                        "number": numbers.get(item["id"], 0),
                        "difficulty": item["difficulty"],
                        "solved": item["id"] in solved_ids,
                    }
                    for item in topic_problems[:6]
                ],
            })
        return ok({
            "problems": result, "topics": topics, "topicGroups": topic_groups,
            "solvedCount": len(solved_ids), "total": total, "page": page,
            "pageSize": page_size, "totalPages": max(1, math.ceil(total / page_size)),
        })


@router.post("/api/problems")
def create_problem(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    title = str(body.get("title", "")).strip()
    if len(title) < 3:
        raise ApiError("Check the problem fields and test cases.", 400)
    base = "".join(character.lower() if character.isalnum() else "-" for character in title).strip("-")[:70] or "custom-problem"
    with db() as connection:
        existing = connection.execute("SELECT COUNT(*) FROM CodingProblem WHERE slug LIKE ?", (f"{base}%",)).fetchone()[0]
        slug = base if not existing else f"{base}-{existing + 1}"
        problem_id = uid()
        difficulty = str(body.get("difficulty", "EASY")).upper()
        insert(connection, "CodingProblem", {
            "id": problem_id, "slug": slug, "title": title[:200], "difficulty": difficulty,
            "statement": str(body.get("statement", "")),
            "inputFormat": body.get("inputFormat"), "outputFormat": body.get("outputFormat"),
            "constraints": body.get("constraints"),
            "examples": str(body.get("examples") or "[]"),
            "hints": "[]", "editorial": "Community-authored problem — no editorial yet.",
            "topics": dumps(body.get("topics") or []),
            "points": 30 if difficulty == "HARD" else 20 if difficulty == "MEDIUM" else 10,
            "isDaily": 0, "createdById": user["id"], "createdAt": now_ms(),
        })
        for order, case in enumerate(body.get("testCases") or []):
            insert(connection, "TestCase", {
                "id": uid(), "problemId": problem_id,
                "input": str(case.get("input", "")), "expectedOutput": str(case.get("output", "")),
                "isHidden": 1 if case.get("hidden") else 0, "order": order,
            })
        return ok({"slug": slug}, 201)


@router.get("/api/problems/{slug}")
def get_problem(slug: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        problem = row(connection, "SELECT * FROM CodingProblem WHERE slug=?", (slug,))
        if not problem:
            raise ApiError("Problem not found.", 404)
        cases = rows(connection, "SELECT input,expectedOutput FROM TestCase WHERE problemId=? AND isHidden=0 ORDER BY \"order\"", (problem["id"],))
        submissions = rows(connection, """
            SELECT id,verdict,language,passed,total,createdAt FROM Submission
            WHERE userId=? AND problemId=? ORDER BY createdAt DESC LIMIT 10
        """, (user["id"], problem["id"]))
        discussions = rows(connection, "SELECT * FROM Post WHERE problemId=? ORDER BY createdAt DESC LIMIT 20", (problem["id"],))
        discussions = [
            {**dict(item), "author": dict(row(connection, "SELECT id,name,avatarUrl FROM User WHERE id=?", (item["authorId"],)) or {}),
             "_count": {
                 "comments": connection.execute("SELECT COUNT(*) FROM Comment WHERE postId=?", (item["id"],)).fetchone()[0],
                 "likes": connection.execute("SELECT COUNT(*) FROM Like WHERE postId=?", (item["id"],)).fetchone()[0],
             }}
            for item in discussions
        ]
        ordered = rows(connection, "SELECT id,slug,title,difficulty,topics FROM CodingProblem ORDER BY createdAt ASC", ())
        index = next((position for position, item in enumerate(ordered) if item["id"] == problem["id"]), -1)
        numbers = {item["id"]: position + 1 for position, item in enumerate(ordered)}
        problem_topics = parse_json(problem["topics"], [])
        primary_topic = problem_topics[0] if problem_topics else ""
        solved_topic_ids = {
            item["problemId"] for item in rows(connection, "SELECT problemId FROM Submission WHERE userId=? AND verdict='ACCEPTED'", (user["id"],))
        }
        topic_problems = [
            {
                "slug": item["slug"], "title": item["title"], "difficulty": item["difficulty"],
                "number": numbers.get(item["id"], 0), "solved": item["id"] in solved_topic_ids,
            }
            for item in ordered if primary_topic and primary_topic in parse_json(item["topics"], [])
        ]
        topic_position = next(
            (position for position, item in enumerate(topic_problems) if item["slug"] == problem["slug"]),
            -1,
        )
        topic_problems = topic_problems[max(0, topic_position - 5):topic_position + 7] if topic_position >= 0 else topic_problems[:12]
        accepted = connection.execute(
            "SELECT COUNT(*) FROM Submission WHERE problemId=? AND verdict='ACCEPTED'", (problem["id"],)
        ).fetchone()[0]
        total_submissions = connection.execute(
            "SELECT COUNT(*) FROM Submission WHERE problemId=?", (problem["id"],)
        ).fetchone()[0]
        examples = parse_json(problem["examples"], [])
        if not isinstance(examples, list):
            examples = [{"input": "", "output": str(examples or "")}]
        return ok({
            "problem": {
                "id": problem["id"], "slug": problem["slug"], "title": problem["title"],
                "number": index + 1 if index >= 0 else 0,
                "prevSlug": ordered[index - 1]["slug"] if index > 0 else None,
                "nextSlug": ordered[index + 1]["slug"] if 0 <= index < len(ordered) - 1 else None,
                "difficulty": problem["difficulty"], "statement": problem["statement"],
                "inputFormat": problem["inputFormat"], "outputFormat": problem["outputFormat"],
                "constraints": problem["constraints"], "examples": examples,
                "hints": parse_json(problem["hints"], []), "editorial": problem["editorial"],
                "topics": problem_topics, "points": problem["points"],
                "accepted": accepted, "totalSubmissions": total_submissions,
                "topicProblems": topic_problems,
                "testCases": [dict(item) for item in cases], "createdById": problem["createdById"],
            },
            "submissions": public(submissions),
            "discussions": public(discussions),
        })


@router.post("/api/problems/{slug}/discussions")
def create_discussion(slug: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    text = str(body.get("body", "")).strip()
    if not text:
        raise ApiError("Write a comment first.", 400)
    with db() as connection:
        problem = row(connection, "SELECT id FROM CodingProblem WHERE slug=?", (slug,))
        if not problem:
            raise ApiError("Problem not found.", 404)
        post_id = uid()
        insert(connection, "Post", {"id": post_id, "authorId": user["id"], "body": text[:4000], "type": "discussion", "problemId": problem["id"], "createdAt": now_ms()})
        post = row(connection, "SELECT * FROM Post WHERE id=?", (post_id,))
        return ok({**dict(post), "author": {"id": user["id"], "name": user["name"], "avatarUrl": user.get("avatarUrl")}, "_count": {"comments": 0, "likes": 0}}, 201)


@router.get("/api/recommendations")
def recommendations(request: Request) -> JSONResponse:
    user = current_user(request)
    limit = min(20, int(request.query_params.get("limit", "8")))
    return ok(recommend(user["id"], limit))


@router.post("/api/execute")
def execute(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    rate_limit(f"execute:{user['id']}", 40, 60000)
    code = str(body.get("code", ""))
    language = str(body.get("language", "javascript"))
    input_text = str(body.get("input", ""))
    timeout = min(10000, max(100, int(body.get("timeout", 5000))))
    result = run_code(code, language, input_text, timeout)
    result["sandbox"] = result.get("sandbox", "isolated-service")
    return ok(result)


@router.get("/api/submissions")
def list_submissions(request: Request) -> JSONResponse:
    user = current_user(request)
    problem_id = request.query_params.get("problemId")
    with db() as connection:
        sql = "SELECT s.*,p.title,p.slug FROM Submission s JOIN CodingProblem p ON p.id=s.problemId WHERE s.userId=?"
        values: tuple = (user["id"],)
        if problem_id:
            sql += " AND s.problemId=?"
            values = (user["id"], problem_id)
        sql += " ORDER BY s.createdAt DESC LIMIT ?"
        values = values + (50 if problem_id else 30,)
        rows_found = rows(connection, sql, values)
        return ok(public(rows_found))


@router.post("/api/submissions")
def submit(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    rate_limit(f"submit:{user['id']}", 25, 60000)
    problem_id = str(body.get("problemId", ""))
    code = str(body.get("code", ""))
    language = str(body.get("language", "javascript"))
    timeout = min(10000, max(100, int(body.get("timeout", 5000))))
    with db() as connection:
        problem = row(connection, "SELECT * FROM CodingProblem WHERE id=?", (problem_id,))
        if not problem:
            raise ApiError("Problem not found.", 404)
        cases = rows(connection, "SELECT * FROM TestCase WHERE problemId=? ORDER BY \"order\"", (problem_id,))
        if not cases:
            raise ApiError("This problem has no test cases yet.", 400)
        passed = 0
        verdict = "ACCEPTED"
        runtime = 0
        memory: int | None = None
        stderr = ""
        failures: list[dict[str, Any]] = []
        for index, case in enumerate(cases):
            result = run_code(code, language, case["input"], timeout)
            runtime += result.get("timeMs") or 0
            if result.get("memoryKb"):
                memory = max(memory or 0, int(result["memoryKb"]))
            if result["verdict"] != "OK":
                verdict = result["verdict"]
                stderr = result.get("stderr") or result.get("error") or ""
                failures.append({
                    "index": index + 1,
                    **({} if case["isHidden"] else {"input": case["input"], "expected": case["expectedOutput"], "actual": result["stdout"]}),
                    "hidden": bool(case["isHidden"]), "verdict": verdict,
                })
                break
            actual = result["stdout"].strip()
            expected = str(case["expectedOutput"]).strip()
            if actual == expected:
                passed += 1
            else:
                verdict = "WRONG_ANSWER"
                failures.append({
                    "index": index + 1,
                    **({} if case["isHidden"] else {"input": case["input"], "expected": expected, "actual": actual}),
                    "hidden": bool(case["isHidden"]), "verdict": verdict,
                })
                break
        submission_id = uid()
        insert(connection, "Submission", {
            "id": submission_id, "userId": user["id"], "problemId": problem_id,
            "language": language, "code": code, "verdict": verdict, "passed": passed,
            "total": len(cases), "runtimeMs": runtime, "memoryKb": memory,
            "stderr": stderr[:4000] or None, "createdAt": now_ms(),
        })
        if verdict == "ACCEPTED":
            prior = connection.execute("SELECT COUNT(*) FROM Submission WHERE userId=? AND problemId=? AND verdict='ACCEPTED' AND id<>?", (user["id"], problem_id, submission_id)).fetchone()[0]
            if prior == 0:
                insert(connection, "Achievement", {"id": uid(), "userId": user["id"], "label": f"Solved “{problem['title']}”", "source": "PROBLEM", "earnedAt": now_ms()})
                notify(connection, user["id"], "LEARNING", "Problem solved", f"You solved {problem['title']}.", f"/practice/{problem['slug']}")
            solved_count = connection.execute("SELECT COUNT(DISTINCT problemId) FROM Submission WHERE userId=? AND verdict='ACCEPTED'", (user["id"],)).fetchone()[0]
            if solved_count in {5, 10, 25, 50}:
                insert(connection, "Achievement", {"id": uid(), "userId": user["id"], "label": f"{solved_count} problems solved", "source": "MILESTONE", "earnedAt": now_ms()})
        return ok({
            "id": submission_id, "verdict": verdict, "passed": passed, "total": len(cases),
            "runtimeMs": runtime, "memoryKb": memory, "stderr": stderr[:2000],
            "failures": failures[:5], "createdAt": now_ms(),
        })


def _lines(code: str) -> list[str]:
    return [line.strip() for line in code.splitlines() if line.strip()]


def _recipe_answer(question: str, language: str) -> str:
    text = question.lower()
    snippets: dict[str, dict[str, str]] = {}
    title = ""

    if "reverse" in text:
        title = "reverse a string"
        snippets = {
            "python": {"python": "text = INPUT.strip()\nprint(text[::-1])"},
            "javascript": {"javascript": 'const text = INPUT.trim();\nprint([...text].reverse().join(""));'},
            "typescript": {"typescript": 'const text = INPUT.trim();\nprint([...text].reverse().join(""));'},
            "java": {"java": 'String text = new Scanner(System.in).nextLine();\nSystem.out.println(new StringBuilder(text).reverse());'},
            "cpp": {"cpp": '#include <bits/stdc++.h>\nusing namespace std;\nint main(){ string s; cin >> s; reverse(s.begin(), s.end()); cout << s; }'},
        }
    elif "factorial" in text:
        title = "calculate a factorial"
        snippets = {
            "python": {"python": "n = int(INPUT)\nresult = 1\nfor value in range(2, n + 1):\n    result *= value\nprint(result)"},
            "javascript": {"javascript": "const n = Number(INPUT.trim());\nlet result = 1;\nfor (let i = 2; i <= n; i++) result *= i;\nprint(result);"},
            "typescript": {"typescript": "const n = Number(INPUT.trim());\nlet result = 1;\nfor (let i = 2; i <= n; i++) result *= i;\nprint(result);"},
            "cpp": {"cpp": '#include <iostream>\nusing namespace std;\nint main(){ long long n, result=1; cin>>n; for(long long i=2;i<=n;i++) result*=i; cout<<result; }'},
        }
    elif "fibonacci" in text:
        title = "generate Fibonacci numbers"
        snippets = {
            "python": {"python": "n = int(INPUT)\na, b = 0, 1\nfor _ in range(n):\n    print(a)\n    a, b = b, a + b"},
            "javascript": {"javascript": "const n = Number(INPUT.trim());\nlet a = 0, b = 1;\nfor (let i = 0; i < n; i++) { print(a); [a, b] = [b, a + b]; }"},
            "typescript": {"typescript": "const n = Number(INPUT.trim());\nlet a = 0, b = 1;\nfor (let i = 0; i < n; i++) { print(a); [a, b] = [b, a + b]; }"},
        }
    elif any(word in text for word in ("sort", "sorting", "ascending", "descending")):
        title = "sort numbers"
        snippets = {
            "python": {"python": "values = sorted(int(value) for value in INPUT.split())\nprint(*values)"},
            "javascript": {"javascript": 'const values = INPUT.trim().split(/\\s+/).map(Number).sort((a, b) => a - b);\nprint(values.join(" "));'},
            "typescript": {"typescript": 'const values: number[] = INPUT.trim().split(/\\s+/).map(Number).sort((a, b) => a - b);\nprint(values.join(" "));'},
            "cpp": {"cpp": '#include <bits/stdc++.h>\nusing namespace std;\nint main(){ vector<int> v; int x; while(cin>>x) v.push_back(x); sort(v.begin(),v.end()); for(int n:v) cout<<n<<" "; }'},
        }
    elif any(word in text for word in ("sum", "add numbers", "total")):
        title = "sum numbers"
        snippets = {
            "python": {"python": "values = [int(value) for value in INPUT.split()]\nprint(sum(values))"},
            "javascript": {"javascript": 'const values = INPUT.trim().split(/\\s+/).map(Number);\nprint(values.reduce((total, value) => total + value, 0));'},
            "typescript": {"typescript": 'const values: number[] = INPUT.trim().split(/\\s+/).map(Number);\nprint(values.reduce((total, value) => total + value, 0));'},
        }
    elif any(word in text for word in ("largest", "maximum", "max ", "smallest", "minimum", "min ")):
        title = "find an extreme value"
        snippets = {
            "python": {"python": "values = [int(value) for value in INPUT.split()]\nprint(max(values) if values else None)"},
            "javascript": {"javascript": 'const values = INPUT.trim().split(/\\s+/).map(Number);\nprint(Math.max(...values));'},
            "typescript": {"typescript": 'const values: number[] = INPUT.trim().split(/\\s+/).map(Number);\nprint(Math.max(...values));'},
        }
    elif "palindrome" in text:
        title = "check a palindrome"
        snippets = {
            "python": {"python": "text = INPUT.strip().lower()\nprint(text == text[::-1])"},
            "javascript": {"javascript": 'const text = INPUT.trim().toLowerCase();\nprint(text === [...text].reverse().join(""));'},
            "typescript": {"typescript": 'const text = INPUT.trim().toLowerCase();\nprint(text === [...text].reverse().join(""));'},
        }
    elif "prime" in text:
        title = "check a prime number"
        snippets = {
            "python": {"python": "n = int(INPUT)\nif n < 2:\n    print(False)\nelse:\n    print(all(n % d for d in range(2, int(n ** 0.5) + 1)))"},
            "javascript": {"javascript": "const n = Number(INPUT.trim());\nlet prime = n > 1;\nfor (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;\nprint(prime);"},
            "typescript": {"typescript": "const n = Number(INPUT.trim());\nlet prime = n > 1;\nfor (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;\nprint(prime);"},
        }
    elif any(word in text for word in ("vowel", "count characters", "count letters")):
        title = "count vowels"
        snippets = {
            "python": {"python": "text = INPUT.lower()\nprint(sum(character in 'aeiou' for character in text))"},
            "javascript": {"javascript": 'const text = INPUT.toLowerCase();\nprint((text.match(/[aeiou]/g) || []).length);'},
            "typescript": {"typescript": 'const text = INPUT.toLowerCase();\nprint((text.match(/[aeiou]/g) || []).length);'},
        }

    if not snippets:
        return ""
    chosen = snippets.get(language)
    if not chosen:
        fallback = next(iter(snippets.values()))
        label = language_info(language)["label"]
        return (
            f"I don't have a ready-made {label} template for {title}, but this JavaScript version shows the algorithm. "
            f"Tell me if you want it adapted to {label}.\n\n```javascript\n{fallback['javascript']}\n```"
        )
    code = chosen[language]
    return f"Here is a focused example for {title}:\n\n```{language}\n{code}\n```\n\nThe key step is transforming the input once, then printing the result in the form the problem expects."


def _explain_lines(source: str) -> str:
    output_tokens = ("console.log", "print(", "printf", "cout", "system.out", "echo", "puts")
    input_tokens = ("input(", "stdin", "scanner", "readline", "readlines", "prompt(", "gets", "readfile")
    notes: list[str] = []
    for line in _lines(source)[:10]:
        lowered = line.lower()
        if lowered.startswith(("//", "#", "--", "/*", "*")):
            meaning = "documents intent"
        elif any(token in lowered for token in input_tokens):
            meaning = "reads input"
        elif any(token in lowered for token in output_tokens):
            meaning = "writes output"
        elif re.match(r"^(for|while)\b", lowered) or ".map(" in lowered or ".forEach(" in lowered:
            meaning = "repeats work over a collection"
        elif lowered.startswith("if ") or lowered.startswith("else") or "switch" in lowered:
            meaning = "branches based on a condition"
        elif lowered.startswith("return ") or "return " in lowered:
            meaning = "returns a value to the caller"
        elif re.match(r"^(def |function |class |fn |public |private |const \w+ = \()", lowered):
            meaning = "declares a function, class or named value"
        else:
            meaning = "assigns or computes a value"
        notes.append(f"- `{line}` — {meaning}.")
    return "Line-by-line summary:\n" + "\n".join(notes)


def _debug_notes(source: str, language: str) -> str:
    notes: list[str] = []
    for opening, closing in (("{", "}"), ("(", ")"), ("[", "]")):
        if source.count(opening) != source.count(closing):
            notes.append(f"Check the {opening}{closing} pair: I counted {source.count(opening)} openings and {source.count(closing)} closings.")
    if language in {"javascript", "typescript"}:
        if re.search(r"(?m)^\s*(?:const|let|var|return)\b.*[^;{}]\s*$", source):
            notes.append("A declaration or return may be missing its semicolon.")
        if "==" in source and "===" not in source:
            notes.append("Use `===` in JavaScript/TypeScript unless you intentionally want type coercion.")
        if "None" in source:
            notes.append("JavaScript uses `null` or `undefined`, not Python's `None`.")
        if "print(" in source and "const print" not in source:
            notes.append("`print` is only injected in DevSphere's runner; locally use `console.log`.")
    if language == "python":
        if "\t" in source:
            notes.append("Mixed tabs and spaces in Python cause indentation errors. Use spaces only.")
        if "null" in source:
            notes.append("Python uses `None`, not `null`.")
        if re.search(r"(?m)^\s*(if|for|while|def|class)\b.*[^:]\s*$", source):
            notes.append("A control-flow or function line may be missing its trailing colon.")
    if language in {"c", "cpp", "java", "csharp"} and source and source.count(";") < max(1, len(_lines(source)) // 3):
        notes.append("Several statements may be missing semicolons.")
    if not notes:
        notes.append("I don't see an obvious syntax mismatch in the snippet. Check the exact error line, then print the values feeding that line.")
    return "Likely problems and checks:\n" + "\n".join(f"{index}. {note}" for index, note in enumerate(notes, 1))


def _complexity_note(source: str) -> str:
    loops = sum(1 for line in _lines(source) if re.search(r"\b(for|while)\b", line, re.I))
    if "sort(" in source.lower() or "sorted(" in source.lower():
        return "The sort step is O(n log n). Any loop around it multiplies that cost; check whether the sort can happen once outside the loop."
    if loops >= 2:
        return f"I found about {loops} loop statements. If they are nested, the complexity is likely O(n²) or worse. Try replacing the inner scan with a hash map, set or two-pointer pass."
    if loops == 1:
        return "There is one loop, so this is likely O(n) for a single pass. If it performs a linear search inside the loop, that becomes O(n²)."
    return "There are no obvious loops, so the snippet is likely O(1) apart from any library calls. Check for hidden linear work such as `includes`, `indexOf` or string concatenation in a loop."


def _review_notes(source: str, language: str) -> str:
    lines = _lines(source)
    notes: list[str] = []
    if len(lines) > 25:
        notes.append("Split this into smaller functions so each step can be tested independently.")
    if not any(line.startswith(("//", "#", "--")) for line in lines) and len(lines) > 8:
        notes.append("Add a short comment explaining the non-obvious part of the algorithm.")
    if re.search(r"\b[a-z]\s*=", source):
        notes.append("Use descriptive variable names instead of single letters except for loop counters.")
    if not any(token in source.lower() for token in ("empty", "length", "size", "null", "none")):
        notes.append("Add an explicit check for empty input before indexing or reducing.")
    if language in {"javascript", "typescript"} and "try" not in source and ("JSON.parse" in source or "Number(" in source):
        notes.append("Validate parsed input before using it, or wrap parsing in try/catch.")
    if not notes:
        notes.append("The snippet looks focused. Add a boundary test (empty input and one-element input) before refactoring further.")
    return "Review suggestions:\n" + "\n".join(f"- {note}" for note in notes)


def _concept_answer(focus: str) -> str:
    concepts = [
        ("recursion", "Recursion solves a problem by calling the same function on a smaller input. Every recursive solution needs a base case to stop, and a recursive step that moves toward it. Watch out for repeated work; memoisation can turn exponential recursion into linear or near-linear time."),
        ("binary search", "Binary search repeatedly halves a sorted search range. Compare the middle value with the target, discard the impossible half, and repeat. It runs in O(log n), but only works on sorted data."),
        ("hash", "A hash map stores key/value pairs with average O(1) lookup. Use it when you need to count occurrences, detect duplicates or replace a nested loop with direct lookups."),
        ("dynamic programming", "Dynamic programming stores answers to overlapping subproblems so each one is solved once. Use it when a brute-force recursive solution recomputes the same states repeatedly."),
        ("linked list", "A linked list stores nodes where each node points to the next. Insertion at a known node is O(1), but random access is O(n). Arrays are better for indexing; lists are better for frequent insertions."),
        ("queue", "A queue is first-in, first-out. Use one for breadth-first traversal, scheduling or processing items in arrival order."),
        ("stack", "A stack is last-in, first-out. Use one for undo operations, balanced brackets or depth-first traversal."),
        ("promise", "A Promise represents a value that will be available later. `await` pauses inside an async function until it settles; always handle rejection with try/catch."),
        ("async", "Async code lets other work continue while an operation finishes. Use `await` for dependent operations and `Promise.all` for independent ones."),
        ("object oriented", "Object-oriented programming groups data and behaviour into classes. Prefer small classes with one responsibility and clear interfaces."),
        ("sql join", "A SQL JOIN combines rows from tables using a related key. INNER JOIN keeps matches; LEFT JOIN keeps every row from the left table even when there is no match."),
        ("array", "An array stores values in contiguous positions, giving O(1) access by index. Inserting in the middle is O(n) because later elements must shift."),
    ]
    for keyword, explanation in concepts:
        if keyword in focus:
            return explanation
    return ""


_BINARY_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPERATORS = {ast.UAdd: operator.pos, ast.USub: operator.neg}


def _math_answer(question: str) -> str | None:
    expression = question.strip()
    lowered = expression.lower()
    for prefix in ("what is", "calculate", "compute", "solve"):
        if lowered.startswith(prefix):
            expression = expression[len(prefix):].strip()
            break
    expression = expression.strip().rstrip("?=").strip()
    if not expression or not any(character.isdigit() for character in expression):
        return None
    if not re.fullmatch(r"[0-9+\-*/().\s]+", expression):
        return None
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError:
        return None

    def evaluate(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return evaluate(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPERATORS:
            return _UNARY_OPERATORS[type(node.op)](evaluate(node.operand))
        if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPERATORS:
            return _BINARY_OPERATORS[type(node.op)](evaluate(node.left), evaluate(node.right))
        raise ValueError("Unsupported expression")

    try:
        value = evaluate(tree)
    except (ValueError, ZeroDivisionError, OverflowError):
        return None
    return f"{expression} = {value:g}"


def _general_answer(question: str) -> str | None:
    lowered = question.lower()
    facts = [
        ("invented the internet", "The internet grew out of ARPANET. Vint Cerf and Bob Kahn designed TCP/IP, the core protocol suite that made the global network possible."),
        ("world wide web", "Tim Berners-Lee invented the World Wide Web at CERN in 1989, combining hypertext, URLs and HTTP."),
        ("capital of france", "The capital of France is Paris."),
        ("capital of india", "The capital of India is New Delhi."),
        ("photosynthesis", "Photosynthesis is how plants convert light energy into chemical energy, using carbon dioxide and water to make glucose and oxygen."),
        ("artificial intelligence", "Artificial intelligence is the field of building systems that can perform tasks normally needing human intelligence, such as reasoning, learning, planning and perception."),
        ("machine learning", "Machine learning is a subset of AI where systems learn patterns from data instead of being explicitly programmed for every rule."),
        ("what is python", "Python is a high-level, readable programming language used for web apps, automation, data analysis, AI and scripting."),
        ("what is javascript", "JavaScript is the main programming language of the web browser. It adds interactivity to pages and also runs on servers through Node.js."),
        ("what is react", "React is a JavaScript library for building user interfaces from reusable components, with state-driven rendering."),
        ("what is sql", "SQL is a language for querying and managing relational databases. Use SELECT to read data, INSERT to add it, UPDATE to change it and DELETE to remove it."),
        ("what is html", "HTML is the markup language that structures web pages. CSS controls appearance and JavaScript controls behaviour."),
        ("what is css", "CSS describes how HTML elements look: layout, colours, spacing, typography and responsive behaviour."),
        ("binary search", "Binary search finds a target in a sorted array by repeatedly halving the search range. It runs in O(log n) time."),
        ("recursion", "Recursion is when a function calls itself with a smaller input until it reaches a base case that stops the calls."),
        ("what is git", "Git is a distributed version control system. It tracks snapshots of your project so you can branch, experiment and merge changes safely."),
        ("what is docker", "Docker packages an app and its dependencies into containers, so it runs the same way on different machines."),
        ("what is api", "An API is a defined way for one program to talk to another. A web API usually exposes HTTP endpoints that accept requests and return data."),
        ("what is a database", "A database stores structured information for efficient querying. Relational databases use tables and SQL; document databases store flexible JSON-like records."),
        ("what is an algorithm", "An algorithm is a finite set of steps that turns an input into the desired output. Good algorithms are correct, predictable and efficient."),
        ("what is big o", "Big O notation describes how work grows as input size grows. O(1) is constant, O(n) grows linearly and O(n²) grows quadratically."),
        ("what is a compiler", "A compiler translates source code into another form, usually machine code or bytecode, before the program runs."),
        ("what is an interpreter", "An interpreter runs source code line by line or statement by statement instead of compiling everything ahead of time."),
        ("gravity", "Gravity is the attraction between objects with mass. On Earth it gives objects weight and accelerates falling objects at about 9.8 m/s²."),
        ("solar system", "The solar system is the Sun and everything bound to it by gravity: planets, moons, asteroids, comets and dust."),
        ("world war ii", "World War II was a global conflict from 1939 to 1945 involving most of the world's nations, ending with the defeat of the Axis powers."),
        ("python programming", "Python is a high-level, readable programming language used for web apps, automation, data analysis, AI and scripting."),
        ("node.js", "Node.js runs JavaScript outside the browser, using an event-driven runtime that is common for APIs and tooling."),
    ]
    for keyword, answer in facts:
        if keyword in lowered:
            return answer
    return None


def _howto_answer(focus: str) -> str | None:
    guides = [
        ("learn javascript", "A good JavaScript path: learn variables, functions and arrays; then DOM events; then ES modules, async/await and promises; finally build a small app with fetch and local state. Practise by rebuilding a simple todo list without a framework."),
        ("learn python", "Start with variables, lists, dictionaries, functions and comprehensions. Then learn files, exceptions and modules. Build a command-line tool, then a small API with FastAPI. Practise by solving tiny problems and writing tests."),
        ("learn react", "Learn components, props, state and events first. Then effects, lists/keys, forms and routing. Build a small CRUD app, then add loading/error states. Avoid reaching for a global state library until local state becomes painful."),
        ("learn programming", "Pick one language and stick with it for a month. Learn variables, conditionals, loops, functions and data structures, then build small projects. Read code, write tests and debug errors instead of jumping between tutorials."),
        ("prepare for interview", " practise explaining your projects out loud, review core data structures and complexity, solve a few problems without looking at answers, and prepare concise STAR stories for behavioural questions."),
        ("write a resume", "Lead with a clear summary, then impact-focused bullets such as 'Built X that reduced Y by Z'. Keep it to one page early in your career, mirror the job description keywords and proofread carefully."),
        ("start a project", "Define the smallest useful outcome, choose a boring stack you know, create a repository with a README, build the simplest working version, then add one feature at a time with tests and commits."),
        ("improve my coding", "Write smaller functions, name things for what they mean, add tests around edge cases, and review diffs before committing. Read one good codebase per week and copy its structure decisions."),
        ("study", "Use active recall: read a short section, close it, explain it from memory, then check what you missed. Space reviews across days and solve problems without notes."),
    ]
    for keyword, guide in guides:
        if keyword in focus:
            return guide.strip()
    return None


def _compare_answer(focus: str) -> str | None:
    comparisons = [
        ("javascript", "typescript", "JavaScript is flexible and runs everywhere; TypeScript adds static types that catch mistakes before runtime. For small scripts JavaScript is fine; for larger apps TypeScript usually pays off."),
        ("react", "vue", "React is a UI library with a large ecosystem and explicit state management; Vue is a framework with templates and built-in reactivity. Choose based on team experience and the ecosystem you need."),
        ("python", "javascript", "Python is favoured for data, automation and AI; JavaScript dominates browser interactivity and has a strong server ecosystem. Use the language that fits the problem and team."),
        ("sql", "nosql", "SQL databases are relational, consistent and great for structured queries. NoSQL databases trade rigid schemas for flexible documents and horizontal scale. Pick SQL by default unless your data model truly needs flexibility."),
        ("tcp", "udp", "TCP is reliable and ordered, good for web and file transfer. UDP is faster but does not guarantee delivery, good for live media and DNS."),
    ]
    if not any(token in focus for token in (" vs ", "versus", "difference between", "compare")):
        return None
    for left, right, answer in comparisons:
        if left in focus and right in focus:
            return answer
    return None


def _followup_answer(question: str, history: list[dict[str, Any]]) -> str | None:
    lowered = question.lower()
    last = ""
    for turn in reversed(history):
        if str(turn.get("role", "")).lower() == "assistant":
            last = str(turn.get("content") or "").strip()
            if last:
                break
    if not last:
        return None
    if any(token in lowered for token in ("simpler", "simply", "shorter", "summarise", "summarize")):
        sentences = re.split(r"(?<=[.!?])\s+", last)
        return "In short: " + " ".join(sentences[:2])
    if "example" in lowered and "give me" in lowered:
        return "Example: " + re.split(r"(?<=[.!?])\s+", last)[0]
    if any(token in lowered for token in ("more detail", "explain more", "elaborate", "expand")):
        return "Expanding on my previous answer:\n\n" + last
    return None


def _web_answer(question: str) -> str | None:
    if os.getenv("AI_WEB_LOOKUP", "1").strip().lower() in {"0", "false", "no", "off"}:
        return None
    query = question.strip().strip("?")
    if len(query) < 4 or len(query) > 300:
        return None
    try:
        with httpx.Client(timeout=6, follow_redirects=True) as client:
            instant = client.get("https://api.duckduckgo.com/", params={
                "q": query, "format": "json", "no_html": 1, "skip_disambig": 1, "no_redirect": 1,
            })
            if instant.is_success:
                data = instant.json()
                answer = str(data.get("Answer") or "").strip()
                abstract = str(data.get("AbstractText") or "").strip()
                if answer:
                    return answer
                if abstract:
                    source = str(data.get("AbstractSource") or "DuckDuckGo")
                    return f"{abstract}\n\nSource: {source}."
            lookup = client.get("https://en.wikipedia.org/w/api.php", params={
                "action": "query", "list": "search", "srsearch": query, "format": "json",
            })
            if lookup.is_success:
                results = (lookup.json().get("query") or {}).get("search") or []
                if results:
                    title = str(results[0].get("title") or "").strip()
                    summary = client.get("https://en.wikipedia.org/w/api.php", params={
                        "action": "query", "prop": "extracts", "exintro": 1, "explaintext": 1,
                        "redirects": 1, "format": "json", "titles": title,
                    })
                    if summary.is_success:
                        pages = (summary.json().get("query") or {}).get("pages") or {}
                        for page in pages.values():
                            extract = str(page.get("extract") or "").strip()
                            if extract:
                                return f"{extract}\n\nSource: Wikipedia."
    except Exception:
        return None
    return None


def _offline_ai_answer(
    question: str,
    code: str,
    selection: str,
    language: str,
    mode: str,
    hint_level: int,
    history: list[dict[str, Any]],
) -> str:
    math_result = _math_answer(question)
    if math_result:
        return math_result

    lowered = question.lower()
    if any(phrase in lowered for phrase in ("who are you", "what are you", "your name")):
        return "I'm the DevSphere assistant. Ask me anything — general knowledge, concepts, maths, debugging, code examples or help with the selected snippet."
    if "current time" in lowered or "what time is it" in lowered:
        return f"The current local time is {time.strftime('%H:%M:%S')} on {time.strftime('%Y-%m-%d')}."
    if "today's date" in lowered or "what date is it" in lowered or "current date" in lowered:
        return f"Today's local date is {time.strftime('%A, %B %d, %Y')}."

    followup = _followup_answer(question, history)
    if followup and not (selection or code).strip():
        return followup

    previous = " ".join(
        str(turn.get("content", ""))
        for turn in history[-6:]
        if str(turn.get("role", "")).lower() == "user"
    )
    focus = f"{question} {previous}".lower()
    source = (selection or code).strip()
    label = language_info(language)["label"]
    parts: list[str] = []
    if mode != "ASK" or source:
        parts.extend([f'You asked: "{question}"', f"Language: {label}"])
        if source:
            parts.append(f"I looked at the {'selected code' if selection else 'active file'} ({len(_lines(source))} non-empty lines).")
        else:
            parts.append("No code was attached, so I'm answering from your question.")

    generate_mode = mode == "GENERATE" or any(word in focus for word in ("write code", "give code", "example", "solution for", "how do i"))
    recipe = _recipe_answer(focus, language) if generate_mode else ""
    explained = False

    if mode == "HINT" or any(word in focus for word in ("hint", "stuck", "nudge")):
        hints = [
            "Restate the problem in your own words and identify the exact input and expected output.",
            "Choose one data structure that matches the operation you repeat most often — a hash map for lookups, a set for uniqueness, two pointers for sorted arrays.",
            "Sketch the algorithm on paper with a tiny example before coding it. Check the empty case and the largest case.",
        ]
        parts.append(f"Hint level {min(3, max(1, hint_level))}: {hints[min(3, max(1, hint_level)) - 1]}")
    elif recipe:
        parts.append(recipe)
    elif any(word in focus for word in ("error", "debug", "wrong", "not working", "fails", "exception", "traceback", "undefined", "fix")):
        parts.append(_debug_notes(source, language) if source else "Paste the exact error message and the line that triggers it so I can pinpoint the cause.")
    elif any(word in focus for word in ("complexity", "optimize", "optimise", "performance", "slow", "big o")):
        parts.append(_complexity_note(source) if source else "Share the code or describe the loops so I can estimate its complexity.")
    elif any(word in focus for word in ("review", "improve", "clean up", "refactor", "better")):
        parts.append(_review_notes(source, language) if source else "Paste the code you want reviewed and I'll prioritise concrete improvements.")
    elif any(word in focus for word in ("edge case", "edge cases", "corner case")):
        cases = [
            "empty input or zero",
            "a single element",
            "duplicates and already-sorted data",
            "the maximum constraint size",
            "negative numbers or invalid characters if the statement allows them",
        ]
        parts.append("Edge cases to test:\n" + "\n".join(f"- {item}" for item in cases))
    else:
        concept = _concept_answer(focus)
        if any(word in focus for word in ("explain", "what does", "how does", "understand", "meaning")) and source:
            parts.append("This snippet is about " + ("input and output with a repeated transformation" if any(word in source.lower() for word in ("for", "while", "map")) else "a direct calculation") + ".")
            parts.append(_explain_lines(source))
            explained = True
        elif concept:
            parts.append(concept)
        else:
            general = _general_answer(question) or _compare_answer(focus) or _howto_answer(focus)
            web = None if general else _web_answer(question)
            if general:
                parts.append(general)
            elif web:
                parts.append(web)
            elif any(word in focus for word in ("how to", "steps", "guide", "tutorial")):
                parts.append(
                    "Here's a practical way to approach it:\n"
                    "1. Define the exact outcome you want and the constraints you have.\n"
                    "2. Break the task into the smallest steps you can test independently.\n"
                    "3. Start with the simplest version that works, then improve one step at a time.\n"
                    "4. Check the result against an example and handle the edge cases."
                )
            elif any(word in focus for word in ("why", "when", "where", "who", "which")):
                parts.append("I don't have a reliable offline answer for that specific question. Add an OPENAI_API_KEY for full answers, or rephrase with more context and I'll reason through it with you.")
            else:
                parts.append("I can help with that. Ask a factual question, request a code example, or paste the text you want me to work with.")

    if source and mode not in {"HINT", "DEBUG"} and not recipe and not explained:
        parts.append(_explain_lines(source))
    if mode == "ASK" and not source:
        return "\n\n".join(parts)
    parts.append("If this doesn't cover it, rephrase the question or add more context and I'll narrow it down.")
    return "\n\n".join(parts)


_AI_BASE_SYSTEM = (
    "You are DevSphere AI, a precise and friendly assistant inside a coding workspace. "
    "Answer the user's actual question first. Be direct, practical and concise by default. "
    "Use the attached code only when it is relevant. Use Markdown with fenced code blocks when code helps. "
    "If you are unsure or lack live information, say so plainly instead of inventing facts."
)
_AI_SYSTEM = {
    "ASK": _AI_BASE_SYSTEM,
    "EXPLAIN": _AI_BASE_SYSTEM + " Explain the supplied code clearly, line by line where useful, focusing on what each part does and why.",
    "DEBUG": _AI_BASE_SYSTEM + " Act as a debugging partner. Identify the likely cause, list concrete diagnostic steps, and explain your reasoning.",
    "REVIEW": _AI_BASE_SYSTEM + " Review the code for correctness, readability, naming, complexity and edge cases. Give prioritized, actionable suggestions.",
    "CONCEPT": _AI_BASE_SYSTEM + " Explain the concept using a small concrete example, then state its complexity or trade-offs and when to use it.",
    "GENERATE": _AI_BASE_SYSTEM + " Provide a small focused code example for the request, then explain the key lines briefly.",
    "EDGE_CASES": _AI_BASE_SYSTEM + " List likely edge cases and explain what could break for each one.",
    "HINT": _AI_BASE_SYSTEM + " Give progressive hints for a coding problem. Reveal the minimum needed for the hint level. Never reveal a full solution.",
}


def _parse_ai_input(body: dict[str, Any]) -> dict[str, Any]:
    mode = str(body.get("mode", "ASK")).upper()
    question = str(body.get("question", "")).strip()
    if not question or mode not in _AI_SYSTEM:
        raise ApiError("Check your question and try again.", 400)
    if len(question) > 4000:
        raise ApiError("Ask a question of at most 4000 characters.", 400)

    code = str(body.get("code") or "")[:50000]
    selection = str(body.get("selection") or "")[:20000]
    language = str(body.get("language") or "javascript")[:40]
    try:
        hint_level = min(3, max(1, int(body.get("hintLevel") or 1)))
    except (TypeError, ValueError):
        hint_level = 1

    history: list[dict[str, str]] = []
    raw_history = body.get("history")
    if isinstance(raw_history, list):
        for turn in raw_history[:12]:
            if not isinstance(turn, dict):
                continue
            role = "assistant" if str(turn.get("role", "")).lower() == "assistant" else "user"
            content = str(turn.get("content") or "").strip()[:4000]
            if content:
                history.append({"role": role, "content": content})
    return {
        "mode": mode, "question": question, "code": code, "selection": selection,
        "language": language, "hintLevel": hint_level, "history": history,
        "feature": str(body.get("feature") or "assistant"),
        "context": str(body.get("context") or "")[:20000],
        "conversationId": str(body.get("conversationId") or "").strip()[:120],
        "webSearch": body.get("webSearch", "auto"),
    }


def _is_real_api_key(key: str) -> bool:
    lowered = key.strip().lower()
    if not lowered or lowered in {"none", "null", "changeme", "your-api-key", "openai_api_key", "gemini_api_key"}:
        return False
    if lowered.startswith(("openai_", "gemini_", "your_")):
        return False
    return True


def _ai_model(default: str) -> str:
    fallback = "gpt-4o-mini" if default == "OPENAI_MODEL" else "gemini-3.5-flash-lite"
    model = os.getenv(default, "").strip()
    if not model or model == "local-guide":
        return fallback
    return model


def _ai_configuration() -> tuple[str, str, str, str]:
    preferred = os.getenv("AI_PROVIDER", "").strip().lower()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not _is_real_api_key(openai_key):
        openai_key = ""
    if not _is_real_api_key(gemini_key):
        gemini_key = ""
    base = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    if preferred == "gemini":
        if gemini_key:
            return "gemini", gemini_key, _ai_model("GEMINI_MODEL"), ""
        return "offline", "", "local-guide", ""
    if preferred == "openai":
        if openai_key:
            return "openai", openai_key, _ai_model("OPENAI_MODEL"), base
        return "offline", "", "local-guide", ""
    if openai_key:
        return "openai", openai_key, _ai_model("OPENAI_MODEL"), base
    if gemini_key:
        return "gemini", gemini_key, _ai_model("GEMINI_MODEL"), ""
    return "offline", "", "local-guide", ""


def _env_path() -> Path:
    return Path(__file__).resolve().parents[3] / ".env"


def _read_env_lines() -> list[str]:
    path = _env_path()
    if not path.exists():
        return []
    return path.read_text(encoding="utf-8").splitlines()


def _mask_api_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 8:
        return "••••••••"
    return f"{key[:4]}••••{key[-4:]}"


def _set_env_values(updates: dict[str, str]) -> None:
    lines = _read_env_lines()
    seen: set[str] = set()
    for index, line in enumerate(lines):
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key = stripped.split("=", 1)[0].strip()
        if key in updates:
            value = updates[key].replace("\\", "\\\\").replace('"', '\\"')
            lines[index] = f'{key}="{value}"'
            seen.add(key)
    for key, value in updates.items():
        if key not in seen:
            escaped = value.replace("\\", "\\\\").replace('"', '\\"')
            lines.append(f'{key}="{escaped}"')
    _env_path().write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    for key, value in updates.items():
        os.environ[key] = value


def _build_ai_messages(parsed: dict[str, Any]) -> list[dict[str, str]]:
    mode = str(parsed["mode"])
    context_parts = [
        f"Language: {parsed['language']}",
        f"Selected code:\n```\n{parsed['selection']}\n```" if parsed["selection"] else "",
        f"Full code:\n```\n{parsed['code']}\n```" if parsed["code"] else "",
        f"Request: {parsed['question']}",
        f"Hint level: {parsed['hintLevel']} of 3" if mode == "HINT" else "",
    ]
    messages: list[dict[str, str]] = [{"role": "system", "content": _AI_SYSTEM[mode]}]
    messages.extend(parsed["history"][-8:])
    messages.append({"role": "user", "content": "\n\n".join(part for part in context_parts if part)})
    return messages


def _stream_chunks(text: str, animate: bool):
    buffer = ""
    for word in re.findall(r"\S+\s*", text):
        buffer += word
        if len(buffer) >= 28 or word.endswith("\n"):
            yield buffer
            buffer = ""
            if animate:
                time.sleep(0.012)
    if buffer:
        yield buffer


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _openai_stream(client: httpx.Client, base: str, model: str, key: str, messages: list[dict[str, str]]):
    with client.stream("POST", f"{base}/chat/completions", headers={
        "Content-Type": "application/json", "Authorization": f"Bearer {key}",
    }, json={
        "model": model,
        "temperature": float(os.getenv("AI_TEMPERATURE", "0.3") or 0.3),
        "max_tokens": int(os.getenv("AI_MAX_TOKENS", "900") or 900),
        "stream": True,
        "messages": messages,
    }) as response:
        if not response.is_success:
            raise RuntimeError(f"AI service returned {response.status_code}")
        for line in response.iter_lines():
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                return
            data = json.loads(payload)
            choices = data.get("choices") or []
            if not choices:
                continue
            text = ((choices[0].get("delta") or {}).get("content")) or ""
            if text:
                yield text


def _gemini_stream(client: httpx.Client, model: str, key: str, messages: list[dict[str, str]]):
    system = ""
    contents: list[dict[str, Any]] = []
    for message in messages:
        if message["role"] == "system":
            system = message["content"]
            continue
        role = "user" if message["role"] == "user" else "model"
        contents.append({"role": role, "parts": [{"text": message["content"]}]})
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent"
    with client.stream("POST", url, params={"alt": "sse", "key": key}, json={
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {
            "temperature": float(os.getenv("AI_TEMPERATURE", "0.3") or 0.3),
            "maxOutputTokens": int(os.getenv("AI_MAX_TOKENS", "900") or 900),
        },
    }) as response:
        if not response.is_success:
            raise RuntimeError(f"AI service returned {response.status_code}")
        for line in response.iter_lines():
            if not line.startswith("data:"):
                continue
            data = json.loads(line[5:].strip())
            candidates = data.get("candidates") or []
            if not candidates:
                continue
            parts = ((candidates[0].get("content") or {}).get("parts")) or []
            for part in parts:
                text = part.get("text") or ""
                if text:
                    yield text


def _offline_answer(parsed: dict[str, Any]) -> str:
    return _offline_ai_answer(
        str(parsed["question"]), str(parsed["code"]), str(parsed["selection"]),
        str(parsed["language"]), str(parsed["mode"]), int(parsed["hintLevel"]),
        list(parsed["history"]),
    )


def _ai_events(parsed: dict[str, Any], animate: bool = True, user_id: str = ""):
    yield from ai_service.ai_events(user_id, parsed, animate)


@router.get("/api/ai/config")
def ai_config(request: Request) -> JSONResponse:
    assert_same_origin(request)
    current_user(request)
    return ok(ai_service.ai_status())


@router.post("/api/ai/config")
def save_ai_config(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    if user.get("role") not in {"ADMIN", "RECRUITER"}:
        raise ApiError("Only an administrator can change global AI settings.", 403)
    rate_limit(f"ai-config:{user['id']}", 20, 3600000)
    status = ai_service.ai_status()
    base = str(body.get("baseUrl") or status["baseUrl"]).strip().rstrip("/")
    model = str(body.get("model") or status["model"]).strip()
    return ok(ai_service.update_runtime_config(base, model))


@router.get("/api/ai/status")
def ai_status(request: Request) -> JSONResponse:
    assert_same_origin(request)
    current_user(request)
    return ok(ai_service.ai_status())


@router.post("/api/ai/stream")
def ai_stream(request: Request, body: dict[str, Any] = Body(...)) -> StreamingResponse:
    assert_same_origin(request)
    user = current_user(request)
    feature = str(body.get("feature") or "assistant").strip().lower()
    bucket = "ai-answers" if feature.startswith("answer") else "ai-study" if feature == "study" else "ai"
    rate_limit(f"{bucket}:{user['id']}", 30, 3600000)
    parsed = ai_service.parse_body(body)
    return StreamingResponse(ai_service.ai_events(user["id"], parsed), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "Connection": "keep-alive",
    })


@router.post("/api/ai/answer")
def ai_answer(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    rate_limit(f"ai-answers:{user['id']}", 30, 3600000)
    payload = dict(body)
    payload["feature"] = "answers"
    parsed = ai_service.parse_body(payload)
    return ok(ai_service.complete_ai(user["id"], parsed))


@router.post("/api/ai")
def ai(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    rate_limit(f"ai:{user['id']}", 30, 3600000)
    parsed = ai_service.parse_body(body)
    return ok(ai_service.complete_ai(user["id"], parsed))


@router.get("/api/ai/conversations")
def ai_conversations(request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    kind = request.query_params.get("kind", "").strip().lower()
    if kind not in {"", "assistant", "answers", "study"}:
        kind = ""
    try:
        limit = int(request.query_params.get("limit", "40"))
    except (TypeError, ValueError):
        limit = 40
    items = ai_service.list_conversations(user["id"], kind, limit)
    return ok(public(items))


@router.post("/api/ai/conversations")
def create_ai_conversation(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    kind = str(body.get("kind") or "assistant").strip().lower()
    if kind not in {"assistant", "answers", "study"}:
        raise ApiError("Choose a valid conversation type.", 400)
    conversation_id = ai_service.create_conversation(
        user["id"],
        kind,
        str(body.get("title") or "New chat"),
        str(body.get("context") or "")[:20000],
    )
    return ok({"id": conversation_id, "kind": kind}, 201)


@router.get("/api/ai/conversations/{conversation_id}")
def ai_conversation_detail(conversation_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    conversation = ai_service.owned_conversation(user["id"], conversation_id)
    try:
        limit = int(request.query_params.get("limit", "60"))
    except (TypeError, ValueError):
        limit = 60
    messages = ai_service.conversation_messages(user["id"], conversation_id, limit)
    return ok(public({"conversation": conversation, "messages": messages}))


@router.delete("/api/ai/conversations/{conversation_id}")
def delete_ai_conversation(conversation_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    ai_service.delete_conversation(user["id"], conversation_id)
    return ok({"deleted": True})
