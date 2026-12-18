from __future__ import annotations

import time
import uuid
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.routes import (
    analytics,
    auth,
    documents,
    health,
    intelligence,
    quizzes,
    revision,
    subjects,
    tutor,
)
from app.core.config import Settings, get_settings
from app.core.db import create_engine
from app.core.exceptions import AppError
from app.core.logging import configure_logging, get_logger
from app.core.rate_limit import rate_limiter

log = get_logger("skillforge.api")


def _error_response(status_code: int, code: str, message: str, *, details: Any = None,
                    request_id: str | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "details": details,
                "request_id": request_id,
            }
        },
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    app_settings = settings or get_settings()
    configure_logging(app_settings.LOG_LEVEL, json_output=True)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.engine = None
        if app_settings.DATABASE_URL and app_settings.STORE_BACKEND != "memory":
            app.state.engine = create_engine(app_settings)
        log.info("backend_started", extra={"event": "startup"})
        try:
            yield
        finally:
            engine = getattr(app.state, "engine", None)
            if engine is not None:
                await engine.dispose()

    app = FastAPI(
        title=f"{app_settings.APP_NAME} API",
        version="1.0.0",
        docs_url="/docs" if not app_settings.is_production else None,
        redoc_url=None,
        openapi_url=f"{app_settings.API_V1_PREFIX}/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        request_id = request.headers.get("x-request-id") or f"req_{uuid.uuid4().hex[:16]}"
        request.state.request_id = request_id
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            log.exception(
                "request_failed",
                extra={"event": "request_failed", "request_id": request_id,
                       "method": request.method, "path": request.url.path,
                       "user_id": getattr(request.state, "user_id", None)},
            )
            response = _error_response(
                500, "INTERNAL_SERVER_ERROR", "The server could not complete this request.", request_id=request_id
            )
        response.headers["X-Request-ID"] = request_id
        log.info(
            "request_completed",
            extra={
                "event": "request",
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "latency_ms": int((time.perf_counter() - started) * 1000),
                "user_id": getattr(request.state, "user_id", None),
            },
        )
        return response

    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError):
        return _error_response(
            exc.status_code, exc.code, exc.message, details=exc.details,
            request_id=getattr(request.state, "request_id", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError):
        errors = []
        for err in exc.errors():
            errors.append({
                "loc": [str(part) for part in err.get("loc", [])],
                "msg": err.get("msg", "Invalid value."),
                "type": err.get("type", "value_error"),
            })
        return _error_response(
            422, "VALIDATION_ERROR", "Some fields in the request are not valid.", details=errors,
            request_id=getattr(request.state, "request_id", None),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(request: Request, exc: StarletteHTTPException):
        code = {400: "BAD_REQUEST", 401: "UNAUTHORIZED", 403: "FORBIDDEN", 404: "RESOURCE_NOT_FOUND",
                405: "METHOD_NOT_ALLOWED", 409: "CONFLICT", 429: "RATE_LIMITED"}.get(exc.status_code, "HTTP_ERROR")
        message = str(exc.detail) if exc.detail else "Request failed."
        return _error_response(exc.status_code, code, message,
                               request_id=getattr(request.state, "request_id", None))

    prefix = app_settings.API_V1_PREFIX.rstrip("/")
    for router in (health.router, auth.router, subjects.router, documents.router, intelligence.router,
                   tutor.router, quizzes.router, analytics.router, revision.router):
        app.include_router(router, prefix=prefix)
    app.state.settings = app_settings
    app.state.rate_limiter = rate_limiter
    return app


app = create_app()
