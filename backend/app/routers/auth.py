from __future__ import annotations

import os
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Body, Request
from fastapi.responses import JSONResponse, RedirectResponse

from ..core import (
    ApiError,
    SESSION_COOKIE,
    assert_same_origin,
    create_session,
    current_user,
    db,
    destroy_session,
    fail,
    hash_password,
    insert,
    notify,
    now_ms,
    ok,
    public_user,
    random_token,
    rate_limit,
    remove,
    row,
    sha256,
    uid,
    update,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

APP_URL = os.getenv("NEXT_PUBLIC_APP_URL", "http://localhost:3000")

OAUTH = {
    "github": {
        "id": os.getenv("GITHUB_CLIENT_ID", ""),
        "secret": os.getenv("GITHUB_CLIENT_SECRET", ""),
        "authorize": "https://github.com/login/oauth/authorize",
        "token": "https://github.com/login/oauth/access_token",
        "profile": "https://api.github.com/user",
        "email": "https://api.github.com/user/emails",
        "scope": "read:user user:email",
    },
    "google": {
        "id": os.getenv("GOOGLE_CLIENT_ID", ""),
        "secret": os.getenv("GOOGLE_CLIENT_SECRET", ""),
        "authorize": "https://accounts.google.com/o/oauth2/v2/auth",
        "token": "https://oauth2.googleapis.com/token",
        "profile": "https://www.googleapis.com/oauth2/v3/userinfo",
        "scope": "openid email profile",
    },
}


def mail_configured() -> bool:
    return bool(os.getenv("RESEND_API_KEY", "").strip() or os.getenv("SMTP_HOST", "").strip())


def send_mail(to: str, subject: str, text: str) -> None:
    if not mail_configured():
        return
    resend_key = os.getenv("RESEND_API_KEY", "").strip()
    if resend_key:
        sender = os.getenv("RESEND_FROM") or os.getenv("SMTP_FROM") or "DevSphere <onboarding@resend.dev>"
        response = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"},
            json={"from": sender, "to": [to], "subject": subject, "text": text},
            timeout=15,
        )
        if not response.is_success:
            raise RuntimeError(f"Resend returned {response.status_code}.")
        return
    message = EmailMessage()
    message["From"] = os.getenv("SMTP_FROM", "noreply@devsphere.local")
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    host = os.getenv("SMTP_HOST", "")
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_PASSWORD") or os.getenv("SMTP_PASS")
    with smtplib.SMTP(host, port, timeout=10) as client:
        client.starttls()
        if user and password:
            client.login(user, password)
        client.send_message(message)


def expire_ms(hours: int) -> int:
    return int((datetime.now(timezone.utc) + timedelta(hours=hours)).timestamp() * 1000)


@router.post("/register")
def register(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    rate_limit(f"register:{request.client.host if request.client else 'unknown'}", 8, 3600000)
    name = str(body.get("name", "")).strip()
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    role = str(body.get("role", "DEVELOPER")).upper()
    if len(name) < 2 or "@" not in email or len(password) < 8 or role not in {"DEVELOPER", "RECRUITER"}:
        raise ApiError("Please check the form fields.", 400)
    with db() as connection:
        if row(connection, "SELECT id FROM User WHERE email=?", (email,)):
            raise ApiError("An account with this email already exists.", 409)
        token = random_token()
        user_id = uid()
        insert(connection, "User", {
            "id": user_id,
            "email": email,
            "name": name,
            "passwordHash": hash_password(password),
            "role": role,
            "emailVerified": 0,
            "onboarded": 0,
            "createdAt": now_ms(),
            "updatedAt": now_ms(),
        })
        insert(connection, "VerificationToken", {
            "id": uid(), "tokenHash": sha256(token), "userId": user_id,
            "type": "EMAIL_VERIFY", "expiresAt": expire_ms(24), "createdAt": now_ms(),
        })
        insert(connection, "NotificationPreference", {"id": uid(), "userId": user_id, "flags": "{}"})
        notify(connection, user_id, "SYSTEM", "Welcome to DevSphere", "Complete onboarding to personalize your workspace.")
        verify_url = f"{APP_URL}/verify-email?token={token}"
        send_mail(email, "Verify your DevSphere account", f"Verify your email: {verify_url}")
        response = ok({
            "user": {"id": user_id, "name": name, "email": email, "role": role},
            "onboarded": False,
            **({"devVerifyToken": token} if not mail_configured() else {}),
        }, 201)
        return create_session(connection, user_id, response)


@router.post("/login")
def login(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    rate_limit(f"login:{request.client.host if request.client else 'unknown'}", 20, 900000)
    email = str(body.get("email", "")).strip().lower()
    password = str(body.get("password", ""))
    with db() as connection:
        user = row(connection, "SELECT * FROM User WHERE email=?", (email,))
        if not user or not verify_password(password, user["passwordHash"]):
            raise ApiError("Incorrect email or password.", 401)
        response = ok({
            "user": {"id": user["id"], "name": user["name"], "email": user["email"], "role": user["role"]},
            "onboarded": bool(user["onboarded"]),
        })
        return create_session(connection, user["id"], response)


@router.post("/logout")
def logout(request: Request) -> JSONResponse:
    assert_same_origin(request)
    with db() as connection:
        return destroy_session(connection, request, ok({"signedOut": True}))


@router.get("/me")
def me(request: Request) -> JSONResponse:
    if not request.cookies.get(SESSION_COOKIE):
        return ok({"user": None})
    try:
        user = current_user(request)
    except ApiError as error:
        if error.status == 401:
            return ok({"user": None})
        raise
    with db() as connection:
        profile = row(connection, "SELECT * FROM Profile WHERE userId=?", (user["id"],))
        submissions = connection.execute("SELECT COUNT(*) FROM Submission WHERE userId=?", (user["id"],)).fetchone()[0]
        repositories = connection.execute("SELECT COUNT(*) FROM Repository WHERE ownerId=?", (user["id"],)).fetchone()[0]
        posts = connection.execute("SELECT COUNT(*) FROM Post WHERE authorId=?", (user["id"],)).fetchone()[0]
        return ok({
            "user": {**user, "profile": dict(profile) if profile else None},
            "stats": {"submissions": submissions, "repositories": repositories, "posts": posts},
        })


@router.post("/forgot-password")
def forgot_password(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    rate_limit(f"forgot:{request.client.host if request.client else 'unknown'}", 5, 900000)
    email = str(body.get("email", "")).strip().lower()
    with db() as connection:
        user = row(connection, "SELECT * FROM User WHERE email=?", (email,))
        payload: dict[str, Any] = {"message": "If that account exists, a reset link has been sent."}
        if user:
            token = random_token()
            insert(connection, "VerificationToken", {
                "id": uid(), "tokenHash": sha256(token), "userId": user["id"],
                "type": "PASSWORD_RESET", "expiresAt": expire_ms(1), "createdAt": now_ms(),
            })
            send_mail(email, "Reset your DevSphere password", f"Reset your password: {APP_URL}/reset-password?token={token}")
            if not mail_configured():
                payload["devResetToken"] = token
        return ok(payload)


@router.post("/reset-password")
def reset_password(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    token = str(body.get("token", ""))
    password = str(body.get("password", ""))
    if len(token) < 10 or len(password) < 8:
        raise ApiError("Password must be at least 8 characters.", 400)
    with db() as connection:
        record = row(connection, "SELECT * FROM VerificationToken WHERE tokenHash=?", (sha256(token),))
        if not record or record["type"] != "PASSWORD_RESET" or int(record["expiresAt"]) <= now_ms():
            raise ApiError("This reset link is invalid or has expired.", 400)
        update(connection, "User", {"passwordHash": hash_password(password)}, "id=?", (record["userId"],))
        remove(connection, "VerificationToken", "id=?", (record["id"],))
        remove(connection, "Session", "userId=?", (record["userId"],))
        return ok({"message": "Password updated. You can sign in now."})


@router.post("/verify-email")
def verify_email(request: Request, body: dict[str, Any] = Body(...)) -> JSONResponse:
    assert_same_origin(request)
    token = str(body.get("token", ""))
    if not token:
        raise ApiError("Missing verification token.", 400)
    with db() as connection:
        record = row(connection, "SELECT * FROM VerificationToken WHERE tokenHash=?", (sha256(token),))
        if not record or record["type"] != "EMAIL_VERIFY" or int(record["expiresAt"]) <= now_ms():
            raise ApiError("This verification link is invalid or has expired.", 400)
        update(connection, "User", {"emailVerified": 1}, "id=?", (record["userId"],))
        remove(connection, "VerificationToken", "id=?", (record["id"],))
        return ok({"message": "Email verified."})


@router.get("/providers")
def providers() -> JSONResponse:
    return ok({provider: bool(config["id"] and config["secret"]) for provider, config in OAUTH.items()})


@router.get("/oauth/{provider}")
def oauth_start(provider: str) -> RedirectResponse:
    config = OAUTH.get(provider)
    if not config or not config["id"] or not config["secret"]:
        return RedirectResponse("/login?error=oauth_unavailable")
    state = random_token()
    params = {
        "client_id": config["id"],
        "redirect_uri": f"{APP_URL}/api/auth/oauth/{provider}/callback",
        "response_type": "code",
        "scope": config["scope"],
        "state": state,
    }
    if provider == "google":
        params["access_type"] = "online"
        params["prompt"] = "select_account"
    response = RedirectResponse(f"{config['authorize']}?{urlencode(params)}")
    response.set_cookie("devsphere_oauth_state", state, httponly=True, samesite="lax", max_age=600)
    return response


@router.get("/oauth/{provider}/callback")
async def oauth_callback(provider: str, request: Request) -> RedirectResponse:
    config = OAUTH.get(provider)
    if not config or not config["id"] or not config["secret"]:
        return RedirectResponse("/login?error=oauth_unavailable")
    code = request.query_params.get("code")
    state = request.query_params.get("state")
    expected = request.cookies.get("devsphere_oauth_state")
    if not code or not state or state != expected:
        raise ApiError("OAuth state mismatch. Please try again.", 400)
    async with httpx.AsyncClient(timeout=15) as client:
        token_response = await client.post(config["token"], data={
            "client_id": config["id"],
            "client_secret": config["secret"],
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": f"{APP_URL}/api/auth/oauth/{provider}/callback",
        }, headers={"Accept": "application/json"})
        if not token_response.is_success:
            raise ApiError("OAuth token exchange failed.", 502)
        access_token = token_response.json().get("access_token")
        if not access_token:
            raise ApiError("OAuth provider did not return an access token.", 502)
        headers = {"Authorization": f"Bearer {access_token}", "Accept": "application/json"}
        profile_response = await client.get(config["profile"], headers=headers)
        if not profile_response.is_success:
            raise ApiError("Could not load your OAuth profile.", 502)
        profile = profile_response.json()
        email = str(profile.get("email", "")).lower()
        if not email and provider == "github":
            emails = await client.get(config["email"], headers=headers)
            candidates = emails.json() if emails.is_success else []
            email = next((item["email"] for item in candidates if item.get("primary") and item.get("verified")), "")
        if not email:
            raise ApiError("The OAuth provider did not share an email address.", 400)
        name = str(profile.get("name") or profile.get("login") or email.split("@")[0])[:100]

    with db() as connection:
        user = row(connection, "SELECT * FROM User WHERE email=?", (email,))
        if not user:
            user_id = uid()
            insert(connection, "User", {
                "id": user_id, "email": email, "name": name,
                "passwordHash": hash_password(random_token()), "role": "DEVELOPER",
                "avatarUrl": profile.get("avatar_url") or profile.get("picture"),
                "emailVerified": 1, "onboarded": 0, "createdAt": now_ms(), "updatedAt": now_ms(),
            })
            insert(connection, "NotificationPreference", {"id": uid(), "userId": user_id, "flags": "{}"})
        else:
            user_id = user["id"]
        destination = "/dashboard" if user and user["onboarded"] else "/onboarding"
        response = RedirectResponse(destination)
        response.delete_cookie("devsphere_oauth_state")
        return create_session(connection, user_id, response)
