from __future__ import annotations

import asyncio
import hashlib
import html
import os
import re
import time
from collections import OrderedDict
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any
from urllib.parse import quote_plus, urlparse

import httpx

from .core import ApiError, db, parse_json, rows

STOPWORDS = {
    "a", "an", "and", "any", "are", "as", "at", "be", "by", "can", "do", "does", "find", "for",
    "from", "give", "how", "i", "in", "is", "it", "me", "my", "of", "on", "or", "please", "question",
    "questions", "show", "some", "that", "the", "to", "what", "when", "where", "which", "who", "why",
    "with", "you", "your",
}

LANGUAGE_ALIASES = {
    "python": "Python", "java": "Java", "javascript": "JavaScript", "typescript": "TypeScript",
    "c++": "C++", "cpp": "C++", "c#": "C#", "csharp": "C#", "golang": "Go", "go": "Go",
    "rust": "Rust", "ruby": "Ruby", "php": "PHP", "swift": "Swift", "kotlin": "Kotlin",
    "sql": "SQL", "html": "HTML", "css": "CSS", "react": "React", "node": "Node.js",
    "nodejs": "Node.js", "django": "Django", "spring": "Spring", "android": "Android",
}

SUBJECT_KEYWORDS = {
    "algorithms": "Algorithms", "data structures": "Data Structures", "operating system": "Operating Systems",
    "database": "Databases", "computer networks": "Computer Networks", "networking": "Computer Networks",
    "discrete mathematics": "Discrete Mathematics", "mathematics": "Mathematics", "maths": "Mathematics",
    "digital electronics": "Digital Electronics", "electronics": "Electronics", "physics": "Physics",
    "chemistry": "Chemistry", "biology": "Biology", "web development": "Web Development",
    "programming": "Programming", " aptitude": "Aptitude", "exam": "Examination",
}

DIFFICULTY_ORDER = {"EASY": 1, "MEDIUM": 2, "HARD": 3}

SOURCE_KEYWORDS = {
    "geeksforgeeks": "geeksforgeeks", "gfg": "geeksforgeeks", "leetcode": "leetcode",
    "hackerrank": "hackerrank", "codeforces": "codeforces", "codechef": "codechef",
    "stackoverflow": "stackoverflow", "github": "github", "w3schools": "w3schools",
    "mdn": "mdn", "mozilla": "mdn", "university": "university", "exam": "exam",
    "question bank": "questionbank", "devsphere": "devsphere", "internal": "devsphere",
}

WEB_GROUPS = [
    {"source": "GeeksforGeeks", "key": "geeksforgeeks", "query": 'site:geeksforgeeks.org "{query}" question'},
    {"source": "LeetCode", "key": "leetcode", "query": 'site:leetcode.com/problems "{query}"'},
    {"source": "HackerRank", "key": "hackerrank", "query": 'site:hackerrank.com/challenges "{query}"'},
    {"source": "Codeforces", "key": "codeforces", "query": 'site:codeforces.com/problemset "{query}"'},
    {"source": "CodeChef", "key": "codechef", "query": 'site:codechef.com/problems "{query}"'},
    {"source": "Stack Overflow", "key": "stackoverflow", "query": 'site:stackoverflow.com/questions "{query}"'},
    {"source": "GitHub", "key": "github", "query": 'site:github.com "{query}" question issue'},
    {"source": "W3Schools", "key": "w3schools", "query": 'site:w3schools.com "{query}" example question'},
    {"source": "MDN Web Docs", "key": "mdn", "query": 'site:developer.mozilla.org "{query}"'},
    {"source": "University Repository", "key": "university", "query": 'site:.edu "{query}" exam question'},
    {"source": "Question Bank", "key": "questionbank", "query": '"{query}" ("question bank" OR "previous year question" OR "exam question")'},
]

_CACHE: OrderedDict[str, tuple[float, tuple[list[dict[str, Any]], list[dict[str, Any]]]]] = OrderedDict()
_CACHE_LOCK = asyncio.Lock()
_CACHE_VERSION = "2026-11-29-all-difficulty-fix"


class ProviderUnavailable(Exception):
    pass


def _timeout() -> httpx.Timeout:
    try:
        seconds = min(30.0, max(3.0, float(os.getenv("QUESTION_SEARCH_TIMEOUT", "10"))))
    except (TypeError, ValueError):
        seconds = 10.0
    return httpx.Timeout(seconds, connect=5.0)


def _cache_ttl() -> int:
    try:
        return min(3600, max(30, int(os.getenv("QUESTION_CACHE_TTL", "600"))))
    except (TypeError, ValueError):
        return 600


def clean_text(value: Any, limit: int = 400) -> str:
    text = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", str(value or ""), flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    text = re.sub(r"[`*_#>]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()[:limit]


def query_tokens(value: str) -> list[str]:
    return [token for token in re.findall(r"[a-z0-9+#.]+", value.lower()) if len(token) > 1 and token not in STOPWORDS]


def token_match_ratio(text: str, tokens: list[str]) -> float:
    lowered = text.lower()
    if not tokens:
        return 1.0
    return sum(1 for token in tokens if token in lowered) / len(tokens)


def source_key(value: str) -> str:
    text = value.lower().strip()
    for phrase, key in SOURCE_KEYWORDS.items():
        if phrase in text:
            return key
    return re.sub(r"[^a-z0-9]+", "", text)


def iso_created(value: Any) -> str:
    if not value:
        return ""
    try:
        stamp = int(value)
        if stamp > 10_000_000_000:
            stamp //= 1000
        return datetime.fromtimestamp(stamp, timezone.utc).isoformat()
    except (TypeError, ValueError, OSError):
        return str(value)


def detect_difficulty(text: str, rating: Any = None) -> str:
    lowered = text.lower()
    try:
        value = int(rating or 0)
    except (TypeError, ValueError):
        value = 0
    if value:
        return "EASY" if value <= 1200 else "MEDIUM" if value <= 1900 else "HARD"
    if re.search(r"\b(beginner|easy|basic|introductory|simple)\b", lowered):
        return "EASY"
    if re.search(r"\b(intermediate|medium|moderate)\b", lowered):
        return "MEDIUM"
    if re.search(r"\b(advanced|hard|difficult|expert)\b", lowered):
        return "HARD"
    return ""


def detect_language(text: str) -> str:
    lowered = " " + text.lower() + " "
    for alias, label in LANGUAGE_ALIASES.items():
        if re.search(r"(?<![a-z0-9])" + re.escape(alias) + r"(?![a-z0-9])", lowered):
            return label
    return ""


def detect_subject(text: str) -> str:
    lowered = " " + text.lower() + " "
    for phrase, label in SUBJECT_KEYWORDS.items():
        if phrase.strip() in lowered:
            return label
    return ""


def detect_question_type(text: str) -> str:
    lowered = text.lower()
    if re.search(r"\b(previous[- ]year|pyq|past[- ]year|semester exam|midterm|final exam)\b", lowered):
        return "Previous-year question"
    if re.search(r"\b(mcq|multiple choice)\b", lowered):
        return "Multiple choice"
    if re.search(r"\b(coding challenge|program|write code|implement|solution|problem)\b", lowered):
        return "Coding problem"
    if re.search(r"\b(explain|what is|why|how does|difference between)\b", lowered):
        return "Conceptual"
    return "Q&A"


def detect_university(text: str) -> str:
    pattern = r"\b(?:IIT|NIT|IIIT)\s+[A-Z]{2,}(?:\s+[A-Z]{2,})?|\b[A-Z][A-Za-z]+\s+University\b|\bUniversity\s+of\s+[A-Z][A-Za-z]+\b"
    found = re.search(pattern, text)
    return found.group(0) if found else ""


def source_from_url(url: str, fallback: str = "") -> tuple[str, str]:
    host = (urlparse(url).hostname or "").lower()
    combined = f"{host} {fallback}".lower()
    if "geeksforgeeks" in combined:
        return "GeeksforGeeks", "geeksforgeeks"
    if "leetcode" in combined:
        return "LeetCode", "leetcode"
    if "hackerrank" in combined:
        return "HackerRank", "hackerrank"
    if "codeforces" in combined:
        return "Codeforces", "codeforces"
    if "codechef" in combined:
        return "CodeChef", "codechef"
    if "stackoverflow" in combined or "stackexchange" in combined:
        return "Stack Overflow", "stackoverflow"
    if "github" in combined:
        return "GitHub", "github"
    if "w3schools" in combined:
        return "W3Schools", "w3schools"
    if "mozilla" in combined or "developer.mozilla" in combined:
        return "MDN Web Docs", "mdn"
    if host.endswith(".edu") or "university" in combined:
        return "University Repository", "university"
    if "question" in combined and "bank" in combined:
        return "Question Bank", "questionbank"
    return fallback or host.replace("www.", "") or "Web", source_key(fallback or host)


def safe_url(value: Any) -> str:
    url = str(value or "").strip()
    try:
        parsed = urlparse(url)
        if parsed.scheme in {"http", "https"} and parsed.netloc:
            return url
    except ValueError:
        return ""
    return ""


def make_result(**values: Any) -> dict[str, Any]:
    result: dict[str, Any] = {
        "id": "", "origin": "external", "label": "External Question", "title": "", "excerpt": "",
        "description": "", "url": "", "href": "", "source": "Web", "sourceKey": "web",
        "difficulty": "", "subject": "", "language": "", "questionType": "", "university": "",
        "tags": [], "examples": "", "constraints": "", "createdAt": "", "fullAvailable": False,
        "attribution": "", "score": 0.0,
    }
    result.update(values)
    result["href"] = result["href"] or result["url"]
    return result


def split_topics(value: Any) -> list[str]:
    parsed = parse_json(value, [])
    if isinstance(parsed, list):
        return [str(item).strip() for item in parsed if str(item).strip()]
    return [item.strip() for item in str(value or "").replace("|", ",").split(",") if item.strip()]


def internal_question(row_result: Any, kind: str) -> dict[str, Any]:
    if kind == "problem":
        topics = split_topics(row_result["topics"])
        statement = clean_text(row_result["statement"], 500)
        text = " ".join([str(row_result["title"]), " ".join(topics)])
        return make_result(
            id=f"problem:{row_result['slug']}",
            origin="internal",
            label="DevSphere Question",
            title=str(row_result["title"]),
            excerpt=statement or " · ".join(topics),
            description=clean_text(row_result["statement"], 4000),
            href=f"/practice/{row_result['slug']}",
            url=f"/practice/{row_result['slug']}",
            source="DevSphere",
            sourceKey="devsphere",
            difficulty=str(row_result["difficulty"] or ""),
            subject=topics[0] if topics else detect_subject(text),
            language=detect_language(text),
            questionType="Coding problem",
            tags=topics[:8],
            examples=clean_text(row_result["examples"], 1200),
            constraints=clean_text(row_result["constraints"], 1200),
            createdAt=iso_created(row_result["createdAt"]),
            fullAvailable=True,
            attribution="DevSphere",
        )
    body = clean_text(row_result["body"], 500)
    topics = split_topics(row_result["problemTopics"])
    href = row_result["problemSlug"] and f"/practice/{row_result['problemSlug']}?discuss={row_result['id']}" or f"/help?focus={row_result['id']}"
    return make_result(
        id=f"post:{row_result['id']}",
        origin="internal",
        label="DevSphere Question",
        title=str(row_result["problemTitle"] or "Student question"),
        excerpt=body,
        description=body,
        href=href,
        url=href,
        source="DevSphere Community",
        sourceKey="devsphere",
        difficulty=str(row_result["problemDifficulty"] or ""),
        subject=topics[0] if topics else detect_subject(body),
        language=detect_language(body),
        questionType="Student question",
        tags=topics[:8],
        createdAt=iso_created(row_result["createdAt"]),
        fullAvailable=True,
        attribution="DevSphere Community",
    )


def search_internal_sync(filters: dict[str, Any]) -> list[dict[str, Any]]:
    text = " ".join([filters["query"], filters["subject"], filters["language"], filters["topic"]])
    tokens = query_tokens(text)
    limit = 120
    results: list[dict[str, Any]] = []

    def like_clauses(columns: list[str]) -> tuple[str, list[Any]]:
        if not tokens:
            return "1=1", []
        clauses: list[str] = []
        params: list[Any] = []
        for token in tokens[:8]:
            pattern = f"%{token}%"
            clauses.extend(f"LOWER({column}) LIKE LOWER(?)" for column in columns)
            params.extend([pattern] * len(columns))
        return "(" + " OR ".join(clauses) + ")", params

    with db() as connection:
        clause, params = like_clauses(["title", "topics", "statement"])
        extra = ""
        if filters["difficulty"]:
            extra += " AND difficulty = ?"
            params.append(filters["difficulty"])
        if filters["subject"]:
            extra += " AND (topics LIKE ? OR statement LIKE ?)"
            params.extend([f"%{filters['subject']}%", f"%{filters['subject']}%"])
        if filters["language"]:
            extra += " AND (topics LIKE ? OR statement LIKE ? OR title LIKE ?)"
            params.extend([f"%{filters['language']}%"] * 3)
        problems = rows(connection, f"""
            SELECT slug,title,difficulty,topics,statement,examples,constraints,createdAt
            FROM CodingProblem WHERE {clause}{extra}
            ORDER BY createdAt DESC LIMIT ?
        """, (*params, limit))
        results.extend(internal_question(item, "problem") for item in problems)

        clause, params = like_clauses(["p.body", "cp.title", "cp.topics", "u.name"])
        extra = ""
        if filters["difficulty"]:
            extra += " AND (cp.difficulty = ? OR cp.id IS NULL)"
            params.append(filters["difficulty"])
        if filters["subject"]:
            extra += " AND (cp.topics LIKE ? OR p.body LIKE ?)"
            params.extend([f"%{filters['subject']}%", f"%{filters['subject']}%"])
        posts = rows(connection, f"""
            SELECT p.id,p.body,p.createdAt,p.problemId,
                   cp.title AS problemTitle,cp.difficulty AS problemDifficulty,
                   cp.slug AS problemSlug,cp.topics AS problemTopics
            FROM Post p
            JOIN User u ON u.id=p.authorId
            LEFT JOIN CodingProblem cp ON cp.id=p.problemId
            WHERE p.type IN ('question','discussion') AND {clause}{extra}
            ORDER BY p.createdAt DESC LIMIT ?
        """, (*params, limit))
        results.extend(internal_question(item, "post") for item in posts)
    return results


def normalize_web_result(item: dict[str, Any], group: dict[str, str], filters: dict[str, Any]) -> dict[str, Any]:
    url = safe_url(item.get("url"))
    if not url:
        return {}
    title = clean_text(item.get("title"), 220)
    if not title:
        return {}
    excerpt = clean_text(item.get("snippet") or item.get("description") or item.get("content"), 420)
    text = " ".join([title, excerpt, " ".join(item.get("tags") or [])])
    source, source_key_value = source_from_url(url, group["source"])
    tags = [str(tag).strip() for tag in (item.get("tags") or []) if str(tag).strip()][:8]
    return make_result(
        id=f"web:{hashlib.sha1(url.encode('utf-8')).hexdigest()[:16]}",
        title=title,
        excerpt=excerpt,
        description=excerpt,
        url=url,
        source=source,
        sourceKey=source_key_value,
        difficulty=detect_difficulty(text, item.get("rating")),
        subject=detect_subject(text),
        language=detect_language(text),
        questionType=detect_question_type(text),
        university=detect_university(text),
        tags=tags,
        createdAt=iso_created(item.get("createdAt") or item.get("publishedDate")),
        fullAvailable=bool(item.get("fullAvailable")),
        attribution=group["source"],
    )


def stack_exchange_result(item: dict[str, Any]) -> dict[str, Any]:
    url = safe_url(item.get("link"))
    if not url:
        return {}
    title = clean_text(item.get("title"), 220)
    body = clean_text(item.get("body"), 420)
    tags = [str(tag) for tag in (item.get("tags") or [])]
    text = " ".join([title, body, " ".join(tags)])
    return make_result(
        id=f"stackoverflow:{item.get('question_id')}",
        title=title,
        excerpt=body,
        description=body,
        url=url,
        source="Stack Overflow",
        sourceKey="stackoverflow",
        difficulty=detect_difficulty(text),
        subject=detect_subject(text),
        language=detect_language(text),
        questionType=detect_question_type(text),
        tags=tags[:8],
        createdAt=iso_created(item.get("creation_date")),
        fullAvailable=True,
        attribution="Stack Exchange API",
    )


def github_result(item: dict[str, Any]) -> dict[str, Any]:
    url = safe_url(item.get("html_url"))
    if not url:
        return {}
    title = clean_text(item.get("title"), 220)
    body = clean_text(item.get("body"), 420)
    text = " ".join([title, body])
    if "?" not in title and not re.search(r"\b(how|why|question|issue|problem|error|help)\b", text.lower()):
        return {}
    labels = [str(label.get("name")) for label in (item.get("labels") or []) if isinstance(label, dict)]
    return make_result(
        id=f"github:{item.get('id')}",
        title=title,
        excerpt=body,
        description=body,
        url=url,
        source="GitHub",
        sourceKey="github",
        difficulty=detect_difficulty(text),
        subject=detect_subject(text),
        language=detect_language(text),
        questionType="Issue question",
        tags=labels[:8],
        createdAt=iso_created(item.get("created_at")),
        fullAvailable=True,
        attribution="GitHub REST API",
    )


def codeforces_result(item: dict[str, Any]) -> dict[str, Any]:
    contest = item.get("contestId")
    index = item.get("index")
    if not contest or not index:
        return {}
    title = clean_text(item.get("name"), 220)
    tags = [str(tag) for tag in (item.get("tags") or [])]
    rating = item.get("rating")
    text = " ".join([title, " ".join(tags)])
    return make_result(
        id=f"codeforces:{contest}-{index}",
        title=title,
        excerpt="Tags: " + ", ".join(tags[:6]) if tags else "Codeforces programming problem.",
        description="",
        url=f"https://codeforces.com/problemset/problem/{contest}/{index}",
        source="Codeforces",
        sourceKey="codeforces",
        difficulty=detect_difficulty(text, rating),
        subject="Programming",
        language=detect_language(text),
        questionType="Coding problem",
        tags=tags[:8],
        fullAvailable=False,
        attribution="Codeforces API",
    )


async def provider_stack_exchange(client: httpx.AsyncClient, filters: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    params: dict[str, Any] = {
        "site": "stackoverflow",
        "q": filters["query"][:180],
        "pagesize": 18,
        "order": "desc",
        "sort": "relevance",
        "filter": "withbody",
    }
    key = os.getenv("STACK_EXCHANGE_API_KEY", "").strip()
    if key:
        params["key"] = key
    response = await client.get("https://api.stackexchange.com/2.3/search/advanced", params=params)
    response.raise_for_status()
    payload = response.json()
    if payload.get("error_id"):
        raise ProviderUnavailable(str(payload.get("error_message") or "Stack Exchange API rejected the request."))
    items = [stack_exchange_result(item) for item in (payload.get("items") or [])]
    return {"provider": "Stack Exchange", "key": "stackexchange", "status": "ok", "count": len(items), "message": ""}, [item for item in items if item]


async def provider_github(client: httpx.AsyncClient, filters: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    query = f'{filters["query"][:160]} in:title,body is:issue is:public'
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "DevSphere-Question-Explorer"}
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    response = await client.get("https://api.github.com/search/issues", params={
        "q": query, "per_page": 15, "sort": "relevance", "order": "desc",
    }, headers=headers)
    if response.status_code == 403:
        raise ProviderUnavailable("GitHub API rate limit reached. Set GITHUB_TOKEN for a higher limit.")
    response.raise_for_status()
    payload = response.json()
    items = [github_result(item) for item in (payload.get("items") or [])]
    return {"provider": "GitHub", "key": "github", "status": "ok", "count": len(items), "message": ""}, [item for item in items if item]


async def provider_codeforces(client: httpx.AsyncClient, filters: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    response = await client.get("https://codeforces.com/api/problemset.problems")
    response.raise_for_status()
    payload = response.json()
    if payload.get("status") != "OK":
        raise ProviderUnavailable("Codeforces API returned an unsuccessful status.")
    tokens = query_tokens(filters["query"] + " " + filters["subject"] + " " + filters["language"])
    problems = ((payload.get("result") or {}).get("problems")) or []
    if tokens:
        required = max(1, (len(tokens) + 1) // 2)
        scored = []
        for item in problems:
            text = " ".join([clean_text(item.get("name"), 200), " ".join(item.get("tags") or [])])
            ratio = token_match_ratio(text, tokens)
            matched = sum(1 for token in tokens if token in text.lower())
            if matched >= required or ratio >= 0.5:
                scored.append((ratio, item))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        problems = [item for _, item in scored]
    items = [codeforces_result(item) for item in problems[:18]]
    return {"provider": "Codeforces", "key": "codeforces", "status": "ok", "count": len(items), "message": ""}, [item for item in items if item]


async def web_tavily(client: httpx.AsyncClient, query: str) -> list[dict[str, Any]]:
    key = os.getenv("TAVILY_API_KEY", "").strip()
    if not key:
        raise ProviderUnavailable("TAVILY_API_KEY is not configured.")
    response = await client.post("https://api.tavily.com/search", json={
        "api_key": key, "query": query, "max_results": 5, "search_depth": "basic",
    })
    response.raise_for_status()
    return response.json().get("results") or []


async def web_brave(client: httpx.AsyncClient, query: str) -> list[dict[str, Any]]:
    key = os.getenv("BRAVE_SEARCH_API_KEY", "").strip()
    if not key:
        raise ProviderUnavailable("BRAVE_SEARCH_API_KEY is not configured.")
    response = await client.get("https://api.search.brave.com/res/v1/web/search", params={
        "q": query, "count": 5,
    }, headers={"X-Subscription-Token": key, "Accept": "application/json"})
    response.raise_for_status()
    return ((response.json().get("web") or {}).get("results")) or []


async def web_serper(client: httpx.AsyncClient, query: str) -> list[dict[str, Any]]:
    key = os.getenv("SERPER_API_KEY", "").strip()
    if not key:
        raise ProviderUnavailable("SERPER_API_KEY is not configured.")
    response = await client.post("https://google.serper.dev/search", headers={
        "X-API-KEY": key, "Content-Type": "application/json",
    }, json={"q": query, "num": 5})
    response.raise_for_status()
    return response.json().get("organic") or []


WEB_PROVIDERS = {"tavily": web_tavily, "brave": web_brave, "serper": web_serper}
WEB_KEY_ENV = {"tavily": "TAVILY_API_KEY", "brave": "BRAVE_SEARCH_API_KEY", "serper": "SERPER_API_KEY"}


def web_provider_order() -> list[str]:
    configured = os.getenv("QUESTION_SEARCH_PROVIDER", "").strip().lower() or os.getenv("WEB_SEARCH_PROVIDER", "").strip().lower()
    available = [name for name in WEB_PROVIDERS if os.getenv(WEB_KEY_ENV[name], "").strip()]
    if configured in WEB_PROVIDERS:
        return [configured] + [name for name in available if name != configured]
    if configured == "none":
        return []
    return available


def web_queries(filters: dict[str, Any]) -> list[dict[str, str]]:
    requested = source_key(filters["source"])
    if requested and requested not in {"all", "internal", "external"}:
        groups = [group for group in WEB_GROUPS if requested in group["key"] or requested in source_key(group["source"])]
        if groups:
            return groups
    lowered = filters["query"].lower()
    programming = any(token in lowered for token in query_tokens("code programming java python javascript c++ sql web"))
    keys = [
        "geeksforgeeks", "leetcode", "hackerrank", "codeforces", "codechef",
        "stackoverflow", "github", "w3schools", "mdn", "university", "questionbank",
    ]
    if not programming:
        keys = ["stackoverflow", "university", "questionbank", "github", "mdn", "w3schools"]
    chosen = [group for key in keys for group in WEB_GROUPS if group["key"] == key]
    return chosen[:6]


async def provider_web(client: httpx.AsyncClient, filters: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    order = web_provider_order()
    if not order:
        return {"provider": "Web search", "key": "web", "status": "not-configured", "count": 0, "message": "No web search API key is configured."}, []
    messages: list[str] = []
    for name in order:
        try:
            found: list[dict[str, Any]] = []
            failures = 0
            extras = " ".join([filters["subject"], filters["language"], filters["university"], filters["questionType"]]).strip()
            search_text = (filters["query"] + (" " + extras if extras else "")).strip()
            for group in web_queries(filters):
                query = group["query"].replace("{query}", search_text[:200])
                try:
                    raw = await WEB_PROVIDERS[name](client, query)
                except Exception as error:
                    failures += 1
                    messages.append(f"{name}: {error}")
                    continue
                for item in raw:
                    normalized = normalize_web_result(item, group, filters)
                    if normalized:
                        found.append(normalized)
            if failures == len(web_queries(filters)):
                continue
            message = "Some source queries failed; results from available sources are shown." if failures else ""
            return {"provider": f"Web search ({name})", "key": "web", "status": "ok", "count": len(found), "message": message}, found
        except Exception as error:
            messages.append(f"{name}: {error}")
    return {"provider": "Web search", "key": "web", "status": "error", "count": 0, "message": "; ".join(messages[:3]) or "Web search is unavailable."}, []


def provider_enabled(key: str, filters: dict[str, Any]) -> bool:
    configured = [item.strip().lower() for item in os.getenv("QUESTION_PROVIDERS", "stackexchange,codeforces,github,web").split(",") if item.strip()]
    if key not in configured:
        return False
    requested = source_key(filters["source"])
    if not requested or requested in {"all", "internal"}:
        return True
    if requested == "external":
        return True
    if key == "web":
        return requested not in {"internal", "devsphere"}
    return requested in key or requested in source_key({
        "stackexchange": "Stack Overflow", "codeforces": "Codeforces", "github": "GitHub", "web": "web",
    }.get(key, ""))


def source_matches(result: dict[str, Any], requested: str) -> bool:
    key = source_key(requested)
    if not key or key == "all":
        return True
    if key in {"internal", "devsphere"}:
        return result["origin"] == "internal"
    if key == "external":
        return result["origin"] == "external"
    haystack = source_key(" ".join([result["source"], result["sourceKey"], result["url"], " ".join(result["tags"])]))
    return key in haystack or haystack.startswith(key)


def result_matches(result: dict[str, Any], filters: dict[str, Any]) -> bool:
    if not source_matches(result, filters["source"]):
        return False
    text = " ".join([result["title"], result["excerpt"], result["description"], " ".join(result["tags"])]).lower()
    tokens = query_tokens(filters["query"])
    if len(tokens) > 1 and token_match_ratio(text, tokens) == 0:
        return False
    if result["origin"] == "external" and len(tokens) >= 3:
        matched = sum(1 for token in tokens if token in text)
        if matched < 2:
            return False
    difficulty = str(filters.get("difficulty") or "").upper()
    if difficulty and difficulty not in {"ALL", "ANY"} and result["difficulty"] != difficulty:
        return False
    if filters["subject"] and filters["subject"].lower() not in text and filters["subject"].lower() not in result["subject"].lower():
        return False
    if filters["language"]:
        language = filters["language"].lower()
        if language not in text and language not in result["language"].lower() and language not in " ".join(result["tags"]).lower():
            return False
    if filters["university"] and filters["university"].lower() not in result["university"].lower() and filters["university"].lower() not in text:
        return False
    if filters["questionType"]:
        wanted = filters["questionType"].lower()
        if wanted not in result["questionType"].lower() and wanted not in text:
            return False
    if filters["topic"]:
        topic = filters["topic"].lower()
        if topic not in text:
            return False
    return True


def score_result(result: dict[str, Any], filters: dict[str, Any]) -> float:
    tokens = query_tokens(filters["query"])
    title = result["title"].lower()
    tags = " ".join(result["tags"]).lower()
    excerpt = result["excerpt"].lower()
    score = 0.0
    for token in tokens:
        if token in title:
            score += 4
        if token in tags:
            score += 2
        if token in excerpt:
            score += 1
    phrase = filters["query"].strip().lower()
    if phrase and phrase in title:
        score += 8
    elif phrase and phrase in excerpt:
        score += 3
    subject_hint = detect_subject(filters["query"])
    if subject_hint:
        phrases = [phrase.strip() for phrase, label in SUBJECT_KEYWORDS.items() if label == subject_hint]
        if any(phrase in f"{title} {tags} {excerpt}" for phrase in phrases):
            score += 2
    if tokens:
        score += SequenceMatcher(None, phrase, title).ratio() * 3
    if result["origin"] == "internal":
        score += 1.5
    if result["fullAvailable"]:
        score += 0.5
    result["score"] = round(score, 3)
    return score


def dedupe(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    ordered = sorted(results, key=lambda item: (item["origin"] == "internal", item["score"]), reverse=True)
    for result in ordered:
        title = re.sub(r"[^a-z0-9]+", "", result["title"].lower())[:140]
        key = title or result["url"]
        if key in seen:
            continue
        seen.add(key)
        unique.append(result)
    return unique


def sort_results(results: list[dict[str, Any]], sort: str) -> list[dict[str, Any]]:
    if sort == "difficulty":
        return sorted(results, key=lambda item: (DIFFICULTY_ORDER.get(item["difficulty"], 0), -item["score"], item["createdAt"]))
    if sort == "newest":
        return sorted(results, key=lambda item: item["createdAt"], reverse=True)
    return sorted(results, key=lambda item: item["score"], reverse=True)


async def cached_results(key: str, producer: Any) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    async with _CACHE_LOCK:
        cached = _CACHE.get(key)
        if cached and time.monotonic() - cached[0] < _cache_ttl():
            _CACHE.move_to_end(key)
            results, statuses = cached[1]
            return [dict(item) for item in results], [dict(item) for item in statuses]
    value = await producer()
    async with _CACHE_LOCK:
        _CACHE[key] = (time.monotonic(), value)
        while len(_CACHE) > 120:
            _CACHE.popitem(last=False)
    results, statuses = value
    return [dict(item) for item in results], [dict(item) for item in statuses]


def cache_key(filters: dict[str, Any]) -> str:
    raw = "|".join([
        _CACHE_VERSION, filters["query"], filters["subject"], filters["difficulty"], filters["language"],
        filters["source"], filters["university"], filters["questionType"], filters["topic"],
    ])
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


async def search_external(filters: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    tasks: list[tuple[str, Any]] = []
    if provider_enabled("stackexchange", filters):
        tasks.append(("stackexchange", provider_stack_exchange))
    if provider_enabled("codeforces", filters):
        tasks.append(("codeforces", provider_codeforces))
    if provider_enabled("github", filters):
        tasks.append(("github", provider_github))
    if provider_enabled("web", filters):
        tasks.append(("web", provider_web))
    if not tasks:
        return [], [{"provider": "External sources", "key": "external", "status": "skipped", "count": 0, "message": "External search is disabled by filters or configuration."}]

    async with httpx.AsyncClient(timeout=_timeout(), follow_redirects=True) as client:
        responses = await asyncio.gather(*(function(client, filters) for _, function in tasks), return_exceptions=True)
    results: list[dict[str, Any]] = []
    statuses: list[dict[str, Any]] = []
    for (key, _), response in zip(tasks, responses):
        if isinstance(response, Exception):
            statuses.append({"provider": key, "key": key, "status": "error", "count": 0, "message": str(response) or "Provider failed."})
            continue
        status, items = response
        statuses.append(status)
        results.extend(items)
    return results, statuses


def parse_search_body(body: dict[str, Any]) -> dict[str, Any]:
    query = str(body.get("query") or body.get("q") or "").strip()
    if not query or len(query) > 500:
        raise ApiError("Enter a search query of at most 500 characters.", 400)
    try:
        page = min(max(int(body.get("page") or 1), 1), 200)
    except (TypeError, ValueError):
        page = 1
    try:
        page_size = min(max(int(body.get("pageSize") or body.get("limit") or 12), 1), 60)
    except (TypeError, ValueError):
        page_size = 12
    sort = str(body.get("sort") or "relevance").strip().lower()
    if sort not in {"relevance", "difficulty", "newest"}:
        sort = "relevance"
    difficulty = str(body.get("difficulty") or body.get("level") or "").strip().upper()[:20]
    if difficulty in {"ALL", "ANY"}:
        difficulty = ""
    return {
        "query": query,
        "subject": str(body.get("subject") or body.get("subjectOrTopic") or "").strip()[:80],
        "difficulty": difficulty,
        "language": str(body.get("language") or body.get("programmingLanguage") or "").strip()[:40],
        "source": str(body.get("source") or body.get("website") or "").strip()[:80],
        "university": str(body.get("university") or body.get("exam") or "").strip()[:80],
        "questionType": str(body.get("questionType") or body.get("type") or "").strip()[:60],
        "topic": str(body.get("topic") or "").strip()[:80],
        "sort": sort,
        "page": page,
        "pageSize": page_size,
    }


async def search_questions(filters: dict[str, Any]) -> dict[str, Any]:
    async def produce() -> list[dict[str, Any]]:
        internal = await asyncio.to_thread(search_internal_sync, filters)
        external, statuses = await search_external(filters)
        for item in internal:
            score_result(item, filters)
        for item in external:
            score_result(item, filters)
        combined = dedupe(internal + external)
        filtered = [item for item in combined if result_matches(item, filters)]
        return sort_results(filtered, filters["sort"]), statuses
    key = cache_key(filters)
    all_results, statuses = await cached_results(key, produce)
    facets = {
        "subjects": sorted({item["subject"] for item in all_results if item["subject"]})[:24],
        "languages": sorted({item["language"] for item in all_results if item["language"]})[:24],
        "sources": sorted({item["source"] for item in all_results if item["source"]})[:24],
        "questionTypes": sorted({item["questionType"] for item in all_results if item["questionType"]})[:24],
    }
    start = (filters["page"] - 1) * filters["pageSize"]
    page_items = all_results[start:start + filters["pageSize"]]
    return {
        "results": page_items,
        "total": len(all_results),
        "page": filters["page"],
        "pageSize": filters["pageSize"],
        "pageCount": max(1, (len(all_results) + filters["pageSize"] - 1) // filters["pageSize"]),
        "facets": facets,
        "providers": statuses,
        "serverTime": int(time.time() * 1000),
    }


def provider_status() -> dict[str, Any]:
    configured = [item.strip().lower() for item in os.getenv("QUESTION_PROVIDERS", "stackexchange,codeforces,github,web").split(",") if item.strip()]
    web = [
        {"key": name, "provider": name.title(), "configured": bool(os.getenv(WEB_KEY_ENV[name], "").strip())}
        for name in WEB_PROVIDERS
    ]
    return {
        "providers": [
            {"key": "stackexchange", "provider": "Stack Exchange API", "enabled": "stackexchange" in configured, "configured": True, "requiresKey": False},
            {"key": "codeforces", "provider": "Codeforces API", "enabled": "codeforces" in configured, "configured": True, "requiresKey": False},
            {"key": "github", "provider": "GitHub REST API", "enabled": "github" in configured, "configured": True, "requiresKey": False, "tokenSet": bool(os.getenv("GITHUB_TOKEN", "").strip())},
            {"key": "web", "provider": "Web search fallback", "enabled": "web" in configured, "configured": any(item["configured"] for item in web), "requiresKey": True, "options": web},
        ],
        "sources": [group["source"] for group in WEB_GROUPS],
        "cacheTtl": _cache_ttl(),
    }


def suggestions(query: str, limit: int = 10) -> list[str]:
    text = query.strip().lower()
    if len(text) < 2:
        return []
    values: list[str] = []
    with db() as connection:
        for item in rows(connection, "SELECT title FROM CodingProblem WHERE LOWER(title) LIKE ? ORDER BY title LIMIT ?", (f"%{text}%", limit)):
            values.append(str(item["title"]))
    for _, cached in list(_CACHE.values()):
        payload = cached[1]
        items = payload[0] if isinstance(payload, tuple) and payload else payload if isinstance(payload, list) else []
        for item in items:
            if not isinstance(item, dict):
                continue
            title = str(item.get("title") or "")
            if text in title.lower() and title not in values:
                values.append(title)
            if len(values) >= limit:
                break
        if len(values) >= limit:
            break
    return values[:limit]
