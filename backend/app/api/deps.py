from __future__ import annotations

from collections.abc import AsyncIterator

from fastapi import Depends, Request
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.core.exceptions import (
    ConfigurationError,
    ServiceUnavailableError,
    UnauthorizedError,
)
from app.core.rate_limit import rate_limiter
from app.core.security import AuthenticatedUser, verify_supabase_jwt
from app.repositories.store import PostgresStore
from app.services.ai.orchestrator import AIOrchestrator
from app.services.storage import SupabaseStorage


def settings_dep() -> Settings:
    return get_settings()


async def get_current_user(request: Request, settings: Settings = Depends(settings_dep)) -> AuthenticatedUser:
    header = request.headers.get("authorization") or ""
    if not header.lower().startswith("bearer "):
        raise UnauthorizedError("Sign in to use this endpoint.")
    token = header.split(" ", 1)[1].strip()
    if not token:
        raise UnauthorizedError("Sign in to use this endpoint.")
    user = verify_supabase_jwt(token, settings)
    request.state.token_verified = True
    request.state.user_id = user.id
    return user


async def get_store(request: Request, settings: Settings = Depends(settings_dep),
                    user: AuthenticatedUser = Depends(get_current_user)) -> AsyncIterator[PostgresStore]:
    engine = getattr(request.app.state, "engine", None)
    if engine is None:
        raise ServiceUnavailableError(
            "DATABASE_URL is not configured. Set DATABASE_URL so the backend can reach PostgreSQL."
        )
    async with engine.connect() as user_conn, engine.connect() as priv_conn:
        user_tx = await user_conn.begin()
        priv_tx = await priv_conn.begin()
        try:
            if settings.DB_ENFORCE_RLS_ROLE:
                await user_conn.execute(text("SET LOCAL ROLE authenticated"))
            await user_conn.execute(
                text("SELECT set_config('request.jwt.claim.sub', :uid, true)"), {"uid": user.id}
            )
            store = PostgresStore(user_conn, priv_conn)
            yield store
            await user_tx.commit()
            await priv_tx.commit()
        except Exception:
            await user_tx.rollback()
            await priv_tx.rollback()
            raise


def get_storage(settings: Settings = Depends(settings_dep)) -> SupabaseStorage:
    return SupabaseStorage(settings)


def get_ai(user: AuthenticatedUser = Depends(get_current_user),
           store: PostgresStore = Depends(get_store),
           settings: Settings = Depends(settings_dep)) -> AIOrchestrator:
    return AIOrchestrator(settings, store=store, user_id=user.id)


def require_rate_limit(kind: str, *, per_minute: int) -> None:
    def _check(user: AuthenticatedUser = Depends(get_current_user),
               settings: Settings = Depends(settings_dep)) -> None:
        limits = {
            "upload": settings.RATE_LIMIT_UPLOAD_PER_MINUTE,
            "ai": settings.RATE_LIMIT_AI_PER_MINUTE,
            "default": settings.RATE_LIMIT_REQUESTS_PER_MINUTE,
        }
        rate_limiter.check(f"{user.id}:{kind}", limits.get(kind, per_minute))

    return _check


__all__ = [
    "ConfigurationError",
    "get_ai",
    "get_current_user",
    "get_storage",
    "get_store",
    "require_rate_limit",
    "settings_dep",
]
