from __future__ import annotations

from typing import Any

from .core import db, parse_json, row, rows


def recommend(user_id: str, limit: int = 5) -> list[dict[str, Any]]:
    with db() as connection:
        user = row(connection, "SELECT skillLevel,interests FROM User WHERE id=?", (user_id,))
        submissions = rows(connection, """
            SELECT s.problemId, s.verdict, p.topics
            FROM Submission s JOIN CodingProblem p ON p.id=s.problemId
            WHERE s.userId=?
        """, (user_id,))
        solved = {item["problemId"] for item in submissions if item["verdict"] == "ACCEPTED"}
        weak: dict[str, int] = {}
        for item in submissions:
            if item["verdict"] == "ACCEPTED":
                continue
            for topic in parse_json(item["topics"], []):
                weak[topic] = weak.get(topic, 0) + 1
        interests = parse_json(user["interests"] if user else None, [])
        accepted_count = sum(1 for item in submissions if item["verdict"] == "ACCEPTED")
        skill = (user["skillLevel"] if user else None) or "BEGINNER"
        target = "MEDIUM" if accepted_count >= 8 or skill == "ADVANCED" else "EASY"
        placeholders = ",".join("?" for _ in solved) or "NULL"
        problems = rows(connection, f"""
            SELECT id,slug,title,difficulty,topics,points,isDaily
            FROM CodingProblem WHERE id NOT IN ({placeholders}) LIMIT 200
        """, tuple(solved))
    scored: list[dict[str, Any]] = []
    for problem in problems:
        topics = parse_json(problem["topics"], [])
        score = 0
        reasons: list[str] = []
        for topic in topics:
            score += weak.get(topic, 0) * 4
            if topic in interests:
                score += 3
                reasons.append(f"matches your interest in {topic}")
        if problem["difficulty"] == target:
            score += 5
            reasons.append(f"fits your {str(skill).lower()} level")
        if problem["isDaily"]:
            score += 2
            reasons.append("daily challenge")
        scored.append({
            "id": problem["id"], "slug": problem["slug"], "title": problem["title"],
            "difficulty": problem["difficulty"], "topics": topics, "points": problem["points"],
            "score": score,
            "reason": " · ".join(reasons[:2]) or "next in the curated library",
        })
    scored.sort(key=lambda item: (-item["score"], item["points"]))
    return [
        {key: item[key] for key in ("id", "slug", "title", "difficulty", "topics", "points", "reason")}
        for item in scored[:limit]
    ]
