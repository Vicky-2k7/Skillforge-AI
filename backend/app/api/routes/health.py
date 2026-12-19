from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api.deps import get_current_user, get_storage, get_store, settings_dep
from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError
from app.core.security import AuthenticatedUser
from app.services.diagnostics import run_diagnostics
from app.services.storage import SupabaseStorage

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(request: Request, settings: Settings = Depends(settings_dep)) -> JSONResponse:
    engine = getattr(request.app.state, "engine", None)
    if engine is None:
        return JSONResponse(
            status_code=503,
            content={
                "status": "needs_configuration",
                "database": "not_configured",
                "detail": "DATABASE_URL is not configured.",
                "error": {
                    "code": "SERVICE_NOT_CONFIGURED",
                    "message": "DATABASE_URL is not configured.",
                    "details": None,
                },
            },
        )
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise ServiceUnavailableError("The database is not reachable.") from exc
    return JSONResponse(
        status_code=200,
        content={
            "status": "ok",
            "database": "connected",
            "environment": settings.APP_ENV,
            "api_version": "v1",
        },
    )


@router.get("/health/ready")
async def readiness(request: Request, settings: Settings = Depends(settings_dep)) -> JSONResponse:
    engine = getattr(request.app.state, "engine", None)
    ready = engine is not None
    if ready:
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
        except SQLAlchemyError:
            ready = False
    return JSONResponse(
        status_code=200 if ready else 503,
        content={"ready": ready, "checks": {"database": "connected" if ready else "unavailable"}},
    )


@router.get("/diagnostics")
async def diagnostics(
    request: Request,
    settings: Settings = Depends(settings_dep),
    user: AuthenticatedUser = Depends(get_current_user),
    store=Depends(get_store),
    storage: SupabaseStorage = Depends(get_storage),
):
    _ = user
    token_verified = bool(getattr(request.state, "token_verified", False))
    return await run_diagnostics(settings, store, storage, token_verified)
