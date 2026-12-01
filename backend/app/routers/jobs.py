from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse

from ..core import (
    ApiError,
    assert_same_origin,
    current_user,
    current_recruiter,
    db,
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

router = APIRouter(tags=["jobs"])

JOB_TYPES = {"FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "REMOTE"}
APPLICATION_STATUSES = {"APPLIED", "REVIEWED", "SHORTLISTED", "REJECTED", "HIRED"}


def company_payload(connection, company_id: str | None) -> dict[str, Any] | None:
    if not company_id:
        return None
    found = row(connection, "SELECT id,name,website,verified FROM Company WHERE id=?", (company_id,))
    return dict(found) if found else None


def job_payload(connection, item, viewer_id: str, detail: bool = False) -> dict[str, Any]:
    recruiter = row(connection, "SELECT name,avatarUrl FROM User WHERE id=?", (item["recruiterId"],))
    application_count = connection.execute("SELECT COUNT(*) FROM Application WHERE jobId=?", (item["id"],)).fetchone()[0]
    own = row(connection, "SELECT * FROM Application WHERE jobId=? AND applicantId=?", (item["id"], viewer_id))
    applications = []
    if detail and own:
        applications = [{
            "id": own["id"], "status": own["status"],
            "coverLetter": own["coverLetter"], "externalUrl": own["externalUrl"],
        }]
    return public({
        **dict(item),
        "company": company_payload(connection, item["companyId"]),
        "recruiter": dict(recruiter) if recruiter else {"name": "Recruiter", "avatarUrl": None},
        "applications": applications,
        "_count": {"applications": application_count},
        "applied": bool(own),
    })


@router.get("/api/jobs")
def list_jobs(request: Request) -> JSONResponse:
    user = current_user(request)
    query = request.query_params.get("q", "").strip()
    job_type = request.query_params.get("type", "ALL")
    pattern = f"%{query}%"
    with db() as connection:
        sql = """
            SELECT j.* FROM Job j LEFT JOIN Company c ON c.id=j.companyId
            WHERE j.status='OPEN' AND (j.title LIKE ? OR j.description LIKE ? OR j.skills LIKE ? OR c.name LIKE ?)
        """
        values: list[Any] = [pattern, pattern, pattern, pattern]
        if job_type and job_type.upper() != "ALL":
            sql += " AND j.type=?"
            values.append(job_type.upper())
        sql += " ORDER BY j.createdAt DESC LIMIT 60"
        jobs = rows(connection, sql, tuple(values))
        return ok([job_payload(connection, item, user["id"]) for item in jobs])


@router.post("/api/jobs")
def create_job(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_recruiter(request)
    title = str(body.get("title", "")).strip()
    description = str(body.get("description", "")).strip()
    job_type = str(body.get("type", "FULL_TIME")).upper()
    status = str(body.get("status", "OPEN")).upper()
    if len(title) < 2 or len(title) > 200 or len(description) < 20 or job_type not in JOB_TYPES or status not in {"OPEN", "CLOSED"}:
        raise ApiError("Check the opportunity fields.", 400)
    company_id = body.get("companyId") or None
    with db() as connection:
        if company_id and not row(connection, "SELECT id FROM Company WHERE id=? AND ownerId=?", (company_id, user["id"])):
            raise ApiError("Company not found.", 404)
        job_id = uid()
        insert(connection, "Job", {
            "id": job_id, "recruiterId": user["id"], "companyId": company_id,
            "title": title[:200], "description": description,
            "skills": body.get("skills") or None, "location": body.get("location") or None,
            "type": job_type, "experience": body.get("experience") or None,
            "salary": body.get("salary") or None, "verified": 0,
            "externalUrl": body.get("externalUrl") or None, "status": status,
            "createdAt": now_ms(),
        })
        return ok(public(row(connection, "SELECT * FROM Job WHERE id=?", (job_id,))), 201)


@router.get("/api/jobs/{job_id}")
def get_job(job_id: str, request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        job = row(connection, "SELECT * FROM Job WHERE id=?", (job_id,))
        if not job:
            raise ApiError("Opportunity not found.", 404)
        return ok(job_payload(connection, job, user["id"], True))


@router.patch("/api/jobs/{job_id}")
def patch_job(job_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    status = str(body.get("status", "")).upper()
    if status not in {"OPEN", "CLOSED"}:
        raise ApiError("Invalid opportunity status.", 400)
    with db() as connection:
        job = row(connection, "SELECT id FROM Job WHERE id=? AND recruiterId=?", (job_id, user["id"]))
        if not job:
            raise ApiError("Opportunity not found.", 404)
        update(connection, "Job", {"status": status}, "id=?", (job_id,))
        return ok(public(row(connection, "SELECT * FROM Job WHERE id=?", (job_id,))))


@router.post("/api/jobs/{job_id}/apply")
def apply(job_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    if user.get("role") != "DEVELOPER":
        raise ApiError("Developer access required.", 403)
    with db() as connection:
        job = row(connection, "SELECT * FROM Job WHERE id=?", (job_id,))
        if not job or job["status"] != "OPEN":
            raise ApiError("This opportunity is not open.", 404)
        existing = row(connection, "SELECT id FROM Application WHERE jobId=? AND applicantId=?", (job_id, user["id"]))
        application_id = existing["id"] if existing else uid()
        application_values = {
            "status": "APPLIED",
            "coverLetter": body.get("coverLetter") or None,
            "externalUrl": body.get("externalUrl") or None,
            "createdAt": now_ms(),
        }
        if existing:
            update(connection, "Application", application_values, "id=?", (application_id,))
        else:
            insert(connection, "Application", {
                "id": application_id, "jobId": job_id, "applicantId": user["id"], **application_values,
            })
        notify(connection, job["recruiterId"], "JOB", "New application", f"{user['name']} applied to {job['title']}.", f"/jobs/{job_id}")
        return ok({
            "application": public(row(connection, "SELECT * FROM Application WHERE id=?", (application_id,))),
            "externalUrl": job["externalUrl"] or body.get("externalUrl") or None,
        }, 201)


@router.delete("/api/jobs/{job_id}/apply")
def withdraw(job_id: str, request: Request) -> JSONResponse:
    assert_same_origin(request)
    user = current_user(request)
    with db() as connection:
        remove(connection, "Application", "jobId=? AND applicantId=?", (job_id, user["id"]))
        return ok({"withdrawn": True})


@router.get("/api/applications")
def list_applications(request: Request) -> JSONResponse:
    user = current_user(request)
    with db() as connection:
        mine = rows(connection, """
            SELECT a.*,j.title AS jobTitle,j.type AS jobType,j.location AS jobLocation,j.companyId
            FROM Application a JOIN Job j ON j.id=a.jobId
            WHERE a.applicantId=? ORDER BY a.createdAt DESC
        """, (user["id"],))
        mine_data = []
        for item in mine:
            mine_data.append({
                **public(dict(item)),
                "job": {
                    "id": item["jobId"], "title": item["jobTitle"],
                    "type": item["jobType"], "location": item["jobLocation"],
                    "company": company_payload(connection, item["companyId"]),
                },
            })
        received_data: list[dict[str, Any]] = []
        if user.get("role") == "RECRUITER":
            incoming = rows(connection, """
                SELECT a.*,u.name AS applicantName,u.avatarUrl AS applicantAvatar,j.title AS jobTitle
                FROM Application a
                JOIN Job j ON j.id=a.jobId
                JOIN User u ON u.id=a.applicantId
                WHERE j.recruiterId=? ORDER BY a.createdAt DESC
            """, (user["id"],))
            for item in incoming:
                profile = row(connection, "SELECT headline,skills FROM Profile WHERE userId=?", (item["applicantId"],))
                received_data.append({
                    **public(dict(item)),
                    "applicant": {
                        "id": item["applicantId"], "name": item["applicantName"],
                        "avatarUrl": item["applicantAvatar"],
                        "profile": {
                            "headline": profile["headline"] if profile else None,
                            "skills": parse_json(profile["skills"], []) if profile else [],
                        },
                    },
                    "job": {"id": item["jobId"], "title": item["jobTitle"]},
                })
        return ok({"mine": mine_data, "received": received_data})


@router.patch("/api/applications/{application_id}")
def patch_application(application_id: str, request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    user = current_recruiter(request)
    status = str(body.get("status", "")).upper()
    if status not in APPLICATION_STATUSES:
        raise ApiError("Invalid application status.", 400)
    with db() as connection:
        application = row(connection, """
            SELECT a.*,j.title AS jobTitle,j.recruiterId
            FROM Application a JOIN Job j ON j.id=a.jobId WHERE a.id=?
        """, (application_id,))
        if not application or application["recruiterId"] != user["id"]:
            raise ApiError("Application not found.", 404)
        update(connection, "Application", {"status": status}, "id=?", (application_id,))
        notify(
            connection, application["applicantId"], "JOB", "Application update",
            f"{application['jobTitle']}: {status.lower()}.", "/jobs",
        )
        return ok(public(row(connection, "SELECT * FROM Application WHERE id=?", (application_id,))))
