from __future__ import annotations

import base64
import re
from typing import Any

import httpx
from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse

from ..core import (
    ApiError,
    assert_safe_path,
    assert_same_origin,
    blob_hash,
    create_snapshot,
    current_user,
    db,
    diff_snapshots,
    diff_stats,
    dumps,
    insert,
    make_sha,
    now_ms,
    ok,
    owned_repository,
    parse_json,
    public,
    read_snapshot,
    remove,
    row,
    rows,
    uid,
    update,
    visible_repository,
)

router = APIRouter(tags=["repositories"])

LICENSES = {
    "MIT": "MIT License\n\nCopyright (c) {year} {name}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the \"Software\"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND.",
    "APACHE": "Apache License 2.0\n\nLicensed under the Apache License, Version 2.0 (the \"License\"); you may not use this file except in compliance with the License. You may obtain a copy at https://www.apache.org/licenses/LICENSE-2.0\n\nUnless required by applicable law or agreed to in writing, software distributed under the License is distributed on an \"AS IS\" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.",
}
GITIGNORES = {
    "NODE": "node_modules/\n.next/\ndist/\n.env\n*.log\n",
    "PYTHON": "__pycache__/\n*.pyc\n.venv/\n.env\n",
    "JAVA": "target/\n*.class\n.idea/\n",
    "GENERAL": ".DS_Store\n*.log\n.env\n",
}


def branch_row(connection, repository_id: str, name: str):
    return row(connection, "SELECT * FROM Branch WHERE repositoryId=? AND name=?", (repository_id, name))


def branch_files(connection, repository_id: str, branch: str) -> list[dict[str, Any]]:
    found = rows(connection, """
        SELECT path,content,blobHash FROM RepoFile
        WHERE repositoryId=? AND branch=? ORDER BY path ASC
    """, (repository_id, branch))
    return [{"path": item["path"], "content": item["content"], "blobHash": item["blobHash"]} for item in found]


def branch_snapshot(connection, repository_id: str, branch: str) -> str:
    return create_snapshot(branch_files(connection, repository_id, branch))


def commit_row(connection, repository_id: str, sha: str | None):
    if not sha:
        return None
    return row(connection, 'SELECT * FROM "Commit" WHERE repositoryId=? AND sha=?', (repository_id, sha))


def snapshot_for_ref(connection, repository_id: str, ref: str) -> str:
    branch = branch_row(connection, repository_id, ref)
    if branch:
        head = commit_row(connection, repository_id, branch["headSha"])
        return head["snapshot"] if head else branch_snapshot(connection, repository_id, ref)
    commit = commit_row(connection, repository_id, ref)
    if commit:
        return commit["snapshot"]
    return branch_snapshot(connection, repository_id, ref)


def fast_forward_allowed(connection, repository_id: str, target_sha: str | None, source_sha: str | None) -> bool:
    if target_sha and target_sha == source_sha:
        return True
    if not source_sha:
        return False
    if not target_sha:
        return True
    cursor = source_sha
    visited: set[str] = set()
    while cursor and cursor not in visited:
        visited.add(cursor)
        commit = commit_row(connection, repository_id, cursor)
        if not commit:
            return False
        if commit["parentSha"] == target_sha:
            return True
        if not commit["parentSha"]:
            return False
        cursor = commit["parentSha"]
    return False


def replace_branch_files(connection, repository_id: str, branch: str, files: list[dict[str, Any]]) -> None:
    remove(connection, "RepoFile", "repositoryId=? AND branch=?", (repository_id, branch))
    for item in files:
        path = str(item.get("path", ""))
        content = str(item.get("content", ""))
        insert(connection, "RepoFile", {
            "id": uid(), "repositoryId": repository_id, "branch": branch, "path": path,
            "content": content, "blobHash": blob_hash(content), "updatedAt": now_ms(),
        })


def create_git_commit(
    connection,
    repository_id: str,
    author_id: str,
    message: str,
    branch: str,
    parent_sha: str | None,
    files: list[dict[str, Any]],
    sha: str | None = None,
):
    commit_id = uid()
    commit_sha = sha or make_sha(f"commit:{repository_id}:{branch}:{message}")
    insert(connection, "Commit", {
        "id": commit_id, "repositoryId": repository_id, "sha": commit_sha,
        "message": message[:200], "authorId": author_id, "parentSha": parent_sha,
        "snapshot": create_snapshot(files), "branch": branch, "createdAt": now_ms(),
    })
    update(connection, "Branch", {"headSha": commit_sha}, "repositoryId=? AND name=?", (repository_id, branch))
    update(connection, "Repository", {"updatedAt": now_ms()}, "id=?", (repository_id,))
    return row(connection, 'SELECT * FROM "Commit" WHERE id=?', (commit_id,))


def commit_payload(connection, item) -> dict[str, Any]:
    author = row(connection, "SELECT id,name FROM User WHERE id=?", (item["authorId"],))
    return public({**dict(item), "author": dict(author) if author else {"id": item["authorId"], "name": "Developer"}})


def issue_payload(connection, item, comments: bool = True) -> dict[str, Any]:
    author = row(connection, "SELECT name FROM User WHERE id=?", (item["authorId"],))
    assignee = row(connection, "SELECT name FROM User WHERE id=?", (item["assigneeId"],)) if item["assigneeId"] else None
    result: dict[str, Any] = {
        **dict(item),
        "author": dict(author) if author else {"name": "Developer"},
        "assignee": dict(assignee) if assignee else None,
    }
    if comments:
        found = rows(connection, "SELECT * FROM IssueComment WHERE issueId=? ORDER BY createdAt ASC", (item["id"],))
        result["comments"] = [comment_payload(connection, comment) for comment in found]
    return public(result)


def pull_payload(connection, item, comments: bool = True) -> dict[str, Any]:
    author = row(connection, "SELECT name FROM User WHERE id=?", (item["authorId"],))
    result: dict[str, Any] = {**dict(item), "author": dict(author) if author else {"name": "Developer"}}
    if comments:
        found = rows(connection, "SELECT * FROM PRComment WHERE pullRequestId=? ORDER BY createdAt ASC", (item["id"],))
        result["comments"] = [comment_payload(connection, comment) for comment in found]
    return public(result)


def comment_payload(connection, item) -> dict[str, Any]:
    author = row(connection, "SELECT name FROM User WHERE id=?", (item["authorId"],))
    return public({**dict(item), "author": dict(author) if author else {"name": "Developer"}})


def repository_with_branches(connection, repository_id: str) -> dict[str, Any]:
    repository = row(connection, "SELECT * FROM Repository WHERE id=?", (repository_id,))
    branches = rows(connection, "SELECT * FROM Branch WHERE repositoryId=? ORDER BY name ASC", (repository_id,))
    return public({**dict(repository), "branches": [dict(item) for item in branches]})


def create_repository(
    connection,
    user_id: str,
    name: str,
    description: str | None,
    visibility: str,
    files: list[dict[str, str]],
    github_url: str | None = None,
    default_branch: str = "main",
    commit_message: str = "Initial commit",
) -> str:
    repository_id = uid()
    insert(connection, "Repository", {
        "id": repository_id, "ownerId": user_id, "name": name, "description": description,
        "visibility": visibility, "defaultBranch": default_branch, "currentBranch": default_branch,
        "githubUrl": github_url, "createdAt": now_ms(), "updatedAt": now_ms(),
    })
    insert(connection, "Branch", {
        "id": uid(), "repositoryId": repository_id, "name": default_branch, "headSha": "",
    })
    replace_branch_files(connection, repository_id, default_branch, files)
    create_git_commit(connection, repository_id, user_id, commit_message, default_branch, None, files)
    return repository_id


@router.get("/api/repositories")
def list_repositories(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        repositories = rows(connection, """
            SELECT * FROM Repository WHERE ownerId=? OR visibility='PUBLIC'
            ORDER BY updatedAt DESC
        """, (user["id"],))
        result = []
        for item in repositories:
            owner = row(connection, "SELECT id,name FROM User WHERE id=?", (item["ownerId"],))
            result.append({
                **dict(item),
                "owner": dict(owner) if owner else {"id": item["ownerId"], "name": "Developer"},
                "_count": {
                    "commits": connection.execute('SELECT COUNT(*) FROM "Commit" WHERE repositoryId=?', (item["id"],)).fetchone()[0],
                    "issues": connection.execute("SELECT COUNT(*) FROM Issue WHERE repositoryId=?", (item["id"],)).fetchone()[0],
                    "pullRequests": connection.execute("SELECT COUNT(*) FROM PullRequest WHERE repositoryId=?", (item["id"],)).fetchone()[0],
                },
            })
        return ok(public(result))


@router.post("/api/repositories")
def create_repository_route(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    name = str(body.get("name", "")).strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", name):
        raise ApiError("Check the repository name and options.", 400)
    visibility = str(body.get("visibility", "PRIVATE")).upper()
    if visibility not in {"PUBLIC", "PRIVATE"}:
        raise ApiError("Check the repository name and options.", 400)
    description = body.get("description") or None
    if description and len(str(description)) > 300:
        raise ApiError("Check the repository name and options.", 400)
    files: list[dict[str, str]] = []
    if body.get("initReadme", True):
        files.append({
            "path": "README.md",
            "content": f"# {name}\n\n{description or 'A project hosted on DevSphere.'}\n\n## Getting started\n\nDescribe how to run this project here.\n",
        })
    license_key = str(body.get("license", "NONE")).upper()
    if license_key != "NONE":
        template = LICENSES.get(license_key, LICENSES["MIT"])
        files.append({
            "path": "LICENSE",
            "content": template.replace("{year}", str(__import__("datetime").datetime.now().year)).replace("{name}", user["name"]),
        })
    gitignore_key = str(body.get("gitignore", "NONE")).upper()
    if gitignore_key != "NONE":
        files.append({
            "path": ".gitignore",
            "content": GITIGNORES.get(gitignore_key, GITIGNORES["GENERAL"]),
        })
    with db() as connection:
        if row(connection, "SELECT id FROM Repository WHERE ownerId=? AND name=?", (user["id"], name)):
            raise ApiError("You already have a repository with that name.", 409)
        repository_id = create_repository(connection, user["id"], name, description, visibility, files)
        return ok(repository_with_branches(connection, repository_id), 201)


@router.post("/api/repositories/import-github")
def import_github(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    owner = str(body.get("owner", "")).strip()
    repo = str(body.get("repo", "")).strip()
    token = str(body.get("token", "")).strip()
    if not owner or not repo or not token or not re.fullmatch(r"[A-Za-z0-9._-]+", owner) or not re.fullmatch(r"[A-Za-z0-9._-]+", repo):
        raise ApiError("Check the GitHub repository details and token.", 400)
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    with httpx.Client(timeout=30, headers=headers) as client:
        metadata_response = client.get(f"https://api.github.com/repos/{owner}/{repo}")
        if not metadata_response.is_success:
            raise ApiError("Could not load that GitHub repository. Check the name and token.", 400)
        metadata = metadata_response.json()
        branch = str(metadata.get("default_branch") or "main")
        tree_response = client.get(f"https://api.github.com/repos/{owner}/{repo}/git/trees/{branch}?recursive=1")
        if not tree_response.is_success:
            raise ApiError("Could not read that repository's file tree.", 400)
        tree = tree_response.json().get("tree") or []
        files: list[dict[str, str]] = []
        for item in tree:
            if item.get("type") != "blob" or int(item.get("size") or 0) > 200000 or len(files) >= 40:
                continue
            blob_response = client.get(item.get("url"))
            if not blob_response.is_success:
                continue
            content = base64.b64decode(str(blob_response.json().get("content") or "")).decode("utf-8", errors="replace")
            files.append({"path": str(item.get("path") or ""), "content": content})
    with db() as connection:
        base_name = f"{metadata.get('name', repo)}-gh"
        name = base_name
        suffix = 2
        while row(connection, "SELECT id FROM Repository WHERE ownerId=? AND name=?", (user["id"], name)):
            name = f"{base_name}-{suffix}"
            suffix += 1
        repository_id = create_repository(
            connection, user["id"], name,
            metadata.get("description") or None,
            "PRIVATE" if metadata.get("private") else "PUBLIC",
            files,
            str(metadata.get("html_url") or f"https://github.com/{owner}/{repo}"),
            branch,
            f"Imported from GitHub: {owner}/{repo}",
        )
        return ok({"id": repository_id, "filesImported": len(files)}, 201)


@router.get("/api/repositories/{repository_id}")
def get_repository(repository_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        repository = visible_repository(connection, repository_id, user["id"])
        branch = request.query_params.get("branch") or repository["currentBranch"]
        files = rows(connection, """
            SELECT * FROM RepoFile WHERE repositoryId=? AND branch=? ORDER BY path ASC
        """, (repository_id, branch))
        commits = rows(connection, """
            SELECT * FROM "Commit" WHERE repositoryId=? AND branch=? ORDER BY createdAt DESC LIMIT 30
        """, (repository_id, branch))
        branches = rows(connection, "SELECT * FROM Branch WHERE repositoryId=? ORDER BY name ASC", (repository_id,))
        issues = rows(connection, """
            SELECT * FROM Issue WHERE repositoryId=? ORDER BY number DESC LIMIT 30
        """, (repository_id,))
        pulls = rows(connection, """
            SELECT * FROM PullRequest WHERE repositoryId=? ORDER BY number DESC LIMIT 30
        """, (repository_id,))
        head = next((item for item in branches if item["name"] == branch), None)
        head_commit = commit_row(connection, repository_id, head["headSha"] if head else None)
        working_snapshot = create_snapshot([{"path": item["path"], "content": item["content"]} for item in files])
        changes = diff_snapshots(head_commit["snapshot"], working_snapshot) if head_commit else []
        return ok({
            "repository": {
                "id": repository["id"], "name": repository["name"],
                "description": repository["description"], "visibility": repository["visibility"],
                "defaultBranch": repository["defaultBranch"], "currentBranch": repository["currentBranch"],
                "githubUrl": repository["githubUrl"], "owner": {"id": repository["ownerId"]},
            },
            "branch": branch,
            "files": public(files),
            "commits": [commit_payload(connection, item) for item in commits],
            "branches": public(branches),
            "issues": [issue_payload(connection, item) for item in issues],
            "pulls": [pull_payload(connection, item) for item in pulls],
            "workingChanges": [{"path": item["path"], "status": item["status"]} for item in changes],
        })


@router.patch("/api/repositories/{repository_id}")
def patch_repository(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        owned_repository(connection, repository_id, user["id"])
        values: dict[str, Any] = {}
        if "name" in body:
            name = str(body["name"]).strip()
            if not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", name):
                raise ApiError("Check the repository settings.", 400)
            duplicate = row(connection, "SELECT id FROM Repository WHERE ownerId=? AND name=? AND id<>?", (user["id"], name, repository_id))
            if duplicate:
                raise ApiError("You already have a repository with that name.", 409)
            values["name"] = name
        if "description" in body:
            values["description"] = body["description"] or None
        if "visibility" in body:
            visibility = str(body["visibility"]).upper()
            if visibility not in {"PUBLIC", "PRIVATE"}:
                raise ApiError("Check the repository settings.", 400)
            values["visibility"] = visibility
        if "githubUrl" in body:
            values["githubUrl"] = body["githubUrl"] or None
        values["updatedAt"] = now_ms()
        update(connection, "Repository", values, "id=?", (repository_id,))
        return ok(public(row(connection, "SELECT * FROM Repository WHERE id=?", (repository_id,))))


@router.delete("/api/repositories/{repository_id}")
def delete_repository(repository_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        owned_repository(connection, repository_id, user["id"])
        issue_ids = [item["id"] for item in rows(connection, "SELECT id FROM Issue WHERE repositoryId=?", (repository_id,))]
        pull_ids = [item["id"] for item in rows(connection, "SELECT id FROM PullRequest WHERE repositoryId=?", (repository_id,))]
        issue_placeholders = ",".join("?" for _ in issue_ids) or "NULL"
        pull_placeholders = ",".join("?" for _ in pull_ids) or "NULL"
        remove(connection, "IssueComment", f"issueId IN ({issue_placeholders})", tuple(issue_ids))
        remove(connection, "PRComment", f"pullRequestId IN ({pull_placeholders})", tuple(pull_ids))
        for table in ["Commit", "Branch", "RepoFile", "Issue", "PullRequest", "Repository"]:
            remove(connection, table, "repositoryId=?", (repository_id,)) if table != "Repository" else remove(connection, table, "id=?", (repository_id,))
        return ok({"deleted": True})


def put_file(repository_id: str, request: Request, body: dict[str, Any]) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    path = str(body.get("path", "")).strip()
    content = str(body.get("content", ""))
    assert_safe_path(path)
    if len(path) > 300 or "\x00" in path or len(content) > 200000:
        raise ApiError("Check the file path and size.", 400)
    with db() as connection:
        repository = owned_repository(connection, repository_id, user["id"])
        existing = row(connection, """
            SELECT id FROM RepoFile WHERE repositoryId=? AND branch=? AND path=?
        """, (repository_id, repository["currentBranch"], path))
        if existing:
            update(connection, "RepoFile", {
                "content": content, "blobHash": blob_hash(content), "updatedAt": now_ms(),
            }, "id=?", (existing["id"],))
            file_id = existing["id"]
        else:
            file_id = uid()
            insert(connection, "RepoFile", {
                "id": file_id, "repositoryId": repository_id, "branch": repository["currentBranch"],
                "path": path, "content": content, "blobHash": blob_hash(content), "updatedAt": now_ms(),
            })
        update(connection, "Repository", {"updatedAt": now_ms()}, "id=?", (repository_id,))
        return ok(public(row(connection, "SELECT * FROM RepoFile WHERE id=?", (file_id,))))


@router.put("/api/repositories/{repository_id}/files")
def update_file(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    return put_file(repository_id, request, body)


@router.post("/api/repositories/{repository_id}/files")
def create_file(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    return put_file(repository_id, request, body)


@router.delete("/api/repositories/{repository_id}/files")
def delete_file(repository_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    path = str(request.query_params.get("path", "")).strip()
    assert_safe_path(path)
    with db() as connection:
        repository = owned_repository(connection, repository_id, user["id"])
        remove(connection, "RepoFile", "repositoryId=? AND branch=? AND path=?", (repository_id, repository["currentBranch"], path))
        update(connection, "Repository", {"updatedAt": now_ms()}, "id=?", (repository_id,))
        return ok({"deleted": True})


@router.get("/api/repositories/{repository_id}/commits")
def list_commits(repository_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        owned_repository(connection, repository_id, user["id"])
        commits = rows(connection, 'SELECT * FROM "Commit" WHERE repositoryId=? ORDER BY createdAt DESC', (repository_id,))
        return ok([commit_payload(connection, item) for item in commits])


@router.post("/api/repositories/{repository_id}/commits")
def create_commit(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        repository = owned_repository(connection, repository_id, user["id"])
        if str(body.get("action", "")).upper() == "REVERT":
            target = commit_row(connection, repository_id, str(body.get("sha", "")))
            if not target:
                raise ApiError("Commit not found.", 404)
            parent = commit_row(connection, repository_id, target["parentSha"])
            files = read_snapshot(parent["snapshot"]) if parent else []
            replace_branch_files(connection, repository_id, target["branch"], files)
            commit = create_git_commit(
                connection, repository_id, user["id"], f'Revert "{target["message"]}"',
                target["branch"], target["sha"], files,
            )
            return ok(public(dict(commit)), 201)
        message = str(body.get("message", "")).strip()
        branch_name = str(body.get("branch") or "main")
        if not message or len(message) > 200:
            raise ApiError("Enter a commit message.", 400)
        branch = branch_row(connection, repository_id, branch_name)
        if not branch:
            raise ApiError("Branch not found.", 404)
        files = branch_files(connection, repository_id, branch_name)
        head = commit_row(connection, repository_id, branch["headSha"])
        if head and head["snapshot"] == create_snapshot(files):
            raise ApiError("Nothing to commit. The working tree is clean.", 400)
        commit = create_git_commit(
            connection, repository_id, user["id"], message, branch_name, branch["headSha"] or None, files,
        )
        return ok(public(dict(commit)), 201)


@router.post("/api/repositories/{repository_id}/branches")
def branches(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    name = str(body.get("name", "")).strip()
    action = str(body.get("action", "CREATE")).upper()
    if not re.fullmatch(r"[A-Za-z0-9._\/-]{1,60}", name):
        raise ApiError("Check the branch name.", 400)
    with db() as connection:
        repository = owned_repository(connection, repository_id, user["id"])
        branch = branch_row(connection, repository_id, name)
        if action == "SWITCH":
            if not branch:
                raise ApiError("Branch not found.", 404)
            update(connection, "Repository", {"currentBranch": name, "updatedAt": now_ms()}, "id=?", (repository_id,))
            return ok({"currentBranch": name})
        if action == "CREATE":
            if branch:
                raise ApiError("A branch with that name already exists.", 409)
            source = str(body.get("from") or repository["currentBranch"])
            source_branch = branch_row(connection, repository_id, source)
            insert(connection, "Branch", {
                "id": uid(), "repositoryId": repository_id, "name": name,
                "headSha": source_branch["headSha"] if source_branch else "",
            })
            for file in branch_files(connection, repository_id, source):
                insert(connection, "RepoFile", {
                    "id": uid(), "repositoryId": repository_id, "branch": name,
                    "path": file["path"], "content": file["content"],
                    "blobHash": file["blobHash"], "updatedAt": now_ms(),
                })
            return ok(public(branch_row(connection, repository_id, name)), 201)
        if action == "DELETE":
            if name == repository["defaultBranch"]:
                raise ApiError("The default branch cannot be deleted.", 400)
            if not branch:
                raise ApiError("Branch not found.", 404)
            remove(connection, "RepoFile", "repositoryId=? AND branch=?", (repository_id, name))
            remove(connection, "Branch", "id=?", (branch["id"],))
            current = repository["defaultBranch"] if repository["currentBranch"] == name else repository["currentBranch"]
            update(connection, "Repository", {"currentBranch": current, "updatedAt": now_ms()}, "id=?", (repository_id,))
            return ok({"deleted": True})
        if action == "MERGE":
            target_name = str(body.get("from") or repository["defaultBranch"])
            source = branch
            target = branch_row(connection, repository_id, target_name)
            if not source or not target or source["name"] == target["name"]:
                raise ApiError("Source or target branch not found.", 400)
            if not fast_forward_allowed(connection, repository_id, target["headSha"], source["headSha"]):
                raise ApiError("Only fast-forward merges are supported. The target branch has diverged — review it through a pull request instead.", 409)
            files = branch_files(connection, repository_id, source["name"])
            replace_branch_files(connection, repository_id, target["name"], files)
            create_git_commit(
                connection, repository_id, user["id"],
                f"Merge branch '{source['name']}' into '{target['name']}'",
                target["name"], source["headSha"] or None, files,
                f"merge:{repository_id}:{source['name']}:{target['name']}",
            )
            return ok({"merged": True, "branch": target["name"]})
        raise ApiError("Invalid branch action.", 400)


@router.get("/api/repositories/{repository_id}/diff")
def repository_diff(repository_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        repository = visible_repository(connection, repository_id, user["id"])
        base = request.query_params.get("base") or repository["defaultBranch"]
        head = request.query_params.get("head") or repository["currentBranch"]
        diffs = diff_snapshots(snapshot_for_ref(connection, repository_id, base), snapshot_for_ref(connection, repository_id, head))
        return ok({"base": base, "head": head, "diffs": diffs, "stats": diff_stats(diffs)})


@router.get("/api/repositories/{repository_id}/issues")
def list_issues(repository_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        visible_repository(connection, repository_id, user["id"])
        issues = rows(connection, "SELECT * FROM Issue WHERE repositoryId=? ORDER BY number DESC", (repository_id,))
        return ok([issue_payload(connection, item) for item in issues])


@router.post("/api/repositories/{repository_id}/issues")
def create_issue(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    title = str(body.get("title", "")).strip()
    if len(title) < 2 or len(title) > 200:
        raise ApiError("Check the issue fields.", 400)
    with db() as connection:
        visible_repository(connection, repository_id, user["id"])
        number = connection.execute("SELECT COALESCE(MAX(number),0)+1 FROM Issue WHERE repositoryId=?", (repository_id,)).fetchone()[0]
        issue_id = uid()
        insert(connection, "Issue", {
            "id": issue_id, "repositoryId": repository_id, "authorId": user["id"], "number": number,
            "title": title[:200], "body": body.get("body") or None,
            "labels": dumps(body.get("labels") or []), "assigneeId": body.get("assigneeId") or None,
            "status": "OPEN", "createdAt": now_ms(), "updatedAt": now_ms(),
        })
        return ok(public(row(connection, "SELECT * FROM Issue WHERE id=?", (issue_id,))), 201)


@router.patch("/api/repositories/{repository_id}/issues/{issue_id}")
def patch_issue(repository_id: str, issue_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        owned_repository(connection, repository_id, user["id"])
        issue = row(connection, "SELECT id FROM Issue WHERE id=? AND repositoryId=?", (issue_id, repository_id))
        if not issue:
            raise ApiError("Issue not found.", 404)
        values: dict[str, Any] = {}
        if "title" in body:
            title = str(body["title"]).strip()
            if not title or len(title) > 200:
                raise ApiError("Check the issue fields.", 400)
            values["title"] = title[:200]
        if "body" in body:
            values["body"] = body["body"] or None
        if "status" in body:
            status = str(body["status"]).upper()
            if status not in {"OPEN", "CLOSED"}:
                raise ApiError("Invalid issue status.", 400)
            values["status"] = status
        if "labels" in body:
            values["labels"] = dumps(body["labels"] or [])
        if "assigneeId" in body:
            values["assigneeId"] = body["assigneeId"] or None
        values["updatedAt"] = now_ms()
        update(connection, "Issue", values, "id=?", (issue_id,))
        return ok(public(row(connection, "SELECT * FROM Issue WHERE id=?", (issue_id,))))


@router.post("/api/repositories/{repository_id}/issues/{issue_id}/comments")
def issue_comment(repository_id: str, issue_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    text = str(body.get("body", "")).strip()
    if not text or len(text) > 4000:
        raise ApiError("Write a comment of at most 4000 characters.", 400)
    with db() as connection:
        visible_repository(connection, repository_id, user["id"])
        issue = row(connection, "SELECT id FROM Issue WHERE id=? AND repositoryId=?", (issue_id, repository_id))
        if not issue:
            raise ApiError("Issue not found.", 404)
        comment_id = uid()
        insert(connection, "IssueComment", {
            "id": comment_id, "issueId": issue_id, "authorId": user["id"],
            "body": text, "createdAt": now_ms(),
        })
        return ok(comment_payload(connection, row(connection, "SELECT * FROM IssueComment WHERE id=?", (comment_id,))), 201)


@router.get("/api/repositories/{repository_id}/pulls")
def list_pulls(repository_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        visible_repository(connection, repository_id, user["id"])
        pulls = rows(connection, "SELECT * FROM PullRequest WHERE repositoryId=? ORDER BY number DESC", (repository_id,))
        return ok([pull_payload(connection, item) for item in pulls])


@router.post("/api/repositories/{repository_id}/pulls")
def create_pull(repository_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    title = str(body.get("title", "")).strip()
    source_name = str(body.get("sourceBranch", ""))
    target_name = str(body.get("targetBranch", ""))
    if len(title) < 2 or len(title) > 200 or not source_name or not target_name:
        raise ApiError("Check the pull request fields.", 400)
    with db() as connection:
        visible_repository(connection, repository_id, user["id"])
        source = branch_row(connection, repository_id, source_name)
        target = branch_row(connection, repository_id, target_name)
        if not source or not target:
            raise ApiError("Branch not found.", 404)
        source_snapshot = commit_row(connection, repository_id, source["headSha"])["snapshot"] if commit_row(connection, repository_id, source["headSha"]) else branch_snapshot(connection, repository_id, source_name)
        target_snapshot = commit_row(connection, repository_id, target["headSha"])["snapshot"] if commit_row(connection, repository_id, target["headSha"]) else branch_snapshot(connection, repository_id, target_name)
        if source_snapshot == target_snapshot:
            raise ApiError("There are no changes between these branches.", 400)
        number = connection.execute("SELECT COALESCE(MAX(number),0)+1 FROM PullRequest WHERE repositoryId=?", (repository_id,)).fetchone()[0]
        pull_id = uid()
        insert(connection, "PullRequest", {
            "id": pull_id, "repositoryId": repository_id, "authorId": user["id"], "number": number,
            "title": title[:200], "body": body.get("body") or None,
            "sourceBranch": source_name, "targetBranch": target_name,
            "status": "OPEN", "createdAt": now_ms(), "updatedAt": now_ms(),
        })
        diffs = diff_snapshots(target_snapshot, source_snapshot)
        return ok({
            "pull": pull_payload(connection, row(connection, "SELECT * FROM PullRequest WHERE id=?", (pull_id,)), False),
            "diffs": diffs, "stats": diff_stats(diffs),
        }, 201)


@router.patch("/api/repositories/{repository_id}/pulls/{pull_id}")
def patch_pull(repository_id: str, pull_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        owned_repository(connection, repository_id, user["id"])
        pull = row(connection, "SELECT * FROM PullRequest WHERE id=? AND repositoryId=?", (pull_id, repository_id))
        if not pull:
            raise ApiError("Pull request not found.", 404)
        if str(body.get("action", "")).upper() == "MERGE":
            if pull["status"] == "MERGED":
                raise ApiError("This pull request is already merged.", 400)
            source = branch_row(connection, repository_id, pull["sourceBranch"])
            target = branch_row(connection, repository_id, pull["targetBranch"])
            if not source or not target:
                raise ApiError("Branch not found.", 404)
            if not fast_forward_allowed(connection, repository_id, target["headSha"], source["headSha"]):
                raise ApiError("This pull request cannot be merged automatically because the branches have diverged.", 409)
            files = branch_files(connection, repository_id, source["name"])
            replace_branch_files(connection, repository_id, target["name"], files)
            create_git_commit(
                connection, repository_id, user["id"],
                f"Merge pull request #{pull['number']} from {pull['sourceBranch']}",
                target["name"], target["headSha"] or None, files,
                f"pr-merge:{pull_id}:{user['id']}",
            )
            update(connection, "PullRequest", {"status": "MERGED", "updatedAt": now_ms()}, "id=?", (pull_id,))
            return ok(public(row(connection, "SELECT * FROM PullRequest WHERE id=?", (pull_id,))))
        if "status" in body:
            status = str(body["status"]).upper()
            if status not in {"OPEN", "APPROVED", "CHANGES_REQUESTED", "CLOSED", "MERGED"}:
                raise ApiError("Invalid pull request update.", 400)
            update(connection, "PullRequest", {"status": status, "updatedAt": now_ms()}, "id=?", (pull_id,))
        return ok(public(row(connection, "SELECT * FROM PullRequest WHERE id=?", (pull_id,))))


@router.post("/api/repositories/{repository_id}/pulls/{pull_id}/comments")
def pull_comment(repository_id: str, pull_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    text = str(body.get("body", "")).strip()
    if not text or len(text) > 4000:
        raise ApiError("Write a comment of at most 4000 characters.", 400)
    with db() as connection:
        visible_repository(connection, repository_id, user["id"])
        pull = row(connection, "SELECT id FROM PullRequest WHERE id=? AND repositoryId=?", (pull_id, repository_id))
        if not pull:
            raise ApiError("Pull request not found.", 404)
        comment_id = uid()
        insert(connection, "PRComment", {
            "id": comment_id, "pullRequestId": pull_id, "authorId": user["id"],
            "body": text, "createdAt": now_ms(),
        })
        return ok(comment_payload(connection, row(connection, "SELECT * FROM PRComment WHERE id=?", (comment_id,))), 201)
