from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings


def create_engine(settings: Settings) -> AsyncEngine:
    if not settings.DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not configured.")
    url = settings.DATABASE_URL
    # Accept libpq-style URLs by mapping them to the asyncpg driver.
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://") and "+asyncpg" not in url:
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
    connect_args: dict[str, object] = {}
    if "supabase.co" in url or "supabase.com" in url:
        # Supabase's pooler uses a self-signed chain on some plans.
        connect_args["ssl"] = "require"
    return create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        connect_args=connect_args,
    )


def make_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


@asynccontextmanager
async def privileged_session(factory: async_sessionmaker[AsyncSession]) -> AsyncIterator[AsyncSession]:
    async with factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


@asynccontextmanager
async def user_scoped_session(
    factory: async_sessionmaker[AsyncSession], user_id: str, enforce_role: bool = True
) -> AsyncIterator[AsyncSession]:
    """Session that sets the JWT subject and switches to the RLS-enforced role for this transaction."""
    async with factory() as session:
        try:
            if enforce_role:
                await session.execute(text("SET LOCAL ROLE authenticated"))
            await session.execute(
                text("SELECT set_config('request.jwt.claim.sub', :uid, true)"),
                {"uid": user_id},
            )
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
