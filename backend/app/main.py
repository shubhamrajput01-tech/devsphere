from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .core import ApiError, fail, ok
from .routers import account, auth, help, jobs, learning, notifications, platform, questions, repositories, social, uploads

app = FastAPI(title="DevSphere API", version="1.0.0")


@app.exception_handler(ApiError)
async def api_error_handler(_request: Request, error: ApiError) -> JSONResponse:
    return fail(error.message, error.status, error.code)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, _error: RequestValidationError) -> JSONResponse:
    return fail("Check the request and try again.", 400, "VALIDATION_ERROR")


@app.exception_handler(Exception)
async def unexpected_error_handler(_request: Request, _error: Exception) -> JSONResponse:
    return fail("Something went wrong. Please try again.", 500, "INTERNAL_ERROR")


@app.get("/api/health")
def health() -> JSONResponse:
    return ok({"status": "ok"})


app.include_router(auth.router)
app.include_router(account.router)
app.include_router(platform.router)
app.include_router(questions.router)
app.include_router(social.router)
app.include_router(learning.router)
app.include_router(jobs.router)
app.include_router(help.router)
app.include_router(notifications.router)
app.include_router(repositories.router)
app.include_router(uploads.router)
