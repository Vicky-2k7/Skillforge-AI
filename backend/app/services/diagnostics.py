from __future__ import annotations

import time
from datetime import UTC
from typing import Any

from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.core.exceptions import (
    AIProviderError,
    ConfigurationError,
    ServiceUnavailableError,
)
from app.services.ai.providers import provider_configured

_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}


def _entry(status: str, message: str, **extra: Any) -> dict[str, Any]:
    return {"status": status, "message": message, **extra}


async def run_diagnostics(settings: Settings, store: Any, storage: Any, token_verified: bool) -> dict[str, Any]:
    cache_key = f"{settings.APP_ENV}:{settings.AI_DEFAULT_PROVIDER}"
    cached = _CACHE.get(cache_key)
    if cached and time.monotonic() - cached[0] < settings.DIAGNOSTIC_CACHE_SECONDS:
        return cached[1]

    checks: dict[str, Any] = {}
    checks["backend_api"] = _entry("operational", "FastAPI backend answered this request.")

    # Database
    try:
        ok = await store.ping()
        checks["database"] = _entry("operational" if ok else "failed", "Database query succeeded." if ok else "Database query returned no result.")
    except SQLAlchemyError:
        checks["database"] = _entry("failed", "Database connection failed. Check DATABASE_URL and that migrations are applied.")

    # Auth configuration
    auth_configured = bool(settings.SUPABASE_URL and (settings.SUPABASE_JWT_SECRET or settings.SUPABASE_JWKS_URL))
    if not auth_configured:
        missing = []
        if not settings.SUPABASE_URL:
            missing.append("SUPABASE_URL")
        if not settings.SUPABASE_JWT_SECRET and not settings.SUPABASE_JWKS_URL:
            missing.append("SUPABASE_JWT_SECRET or SUPABASE_JWKS_URL")
        checks["supabase_auth"] = _entry("not_configured", f"Missing: {', '.join(missing)}.")
    elif token_verified:
        checks["supabase_auth"] = _entry("operational", "JWT verification succeeded for the current request.")
    else:
        checks["supabase_auth"] = _entry("configured", "Auth settings exist, but token verification was not tested.")

    # Storage bucket
    try:
        ok, message = await storage.bucket_status()
        status = "operational" if ok else ("not_configured" if "not configured" in message.lower() else "failed")
        checks["supabase_storage"] = _entry(status, message, bucket=settings.SUPABASE_STORAGE_BUCKET, private=True)
    except (ConfigurationError, ServiceUnavailableError) as exc:
        checks["supabase_storage"] = _entry("failed", str(exc))

    # Worker heartbeat
    try:
        heartbeat = await store.get_latest_worker_heartbeat()
        if not heartbeat:
            checks["background_worker"] = _entry("not_configured", "No worker heartbeat found. Start the worker process.")
        else:
            last_seen = heartbeat["last_seen_at"]
            now = time.time()
            age = None
            if hasattr(last_seen, "timestamp"):
                age = now - last_seen.timestamp()
            elif isinstance(last_seen, str):
                from datetime import datetime
                parsed = datetime.fromisoformat(last_seen)
                if parsed.tzinfo is None:
                    parsed = parsed.replace(tzinfo=UTC)
                age = now - parsed.timestamp()
            fresh = age is not None and age <= max(60, settings.WORKER_POLL_INTERVAL_SECONDS * 5 + settings.WORKER_HEARTBEAT_INTERVAL_SECONDS)
            checks["background_worker"] = _entry(
                "operational" if fresh else "failed",
                "Worker heartbeat is recent." if fresh else "Worker heartbeat is stale. Check the worker process.",
                last_seen_seconds_ago=round(age, 1) if age is not None else None,
            )
    except SQLAlchemyError:
        checks["background_worker"] = _entry("failed", "Could not read worker heartbeat.")

    # AI text provider connectivity (real probe, tiny token use)
    providers: dict[str, Any] = {}
    from app.services.ai.providers import build_provider

    for name in dict.fromkeys([settings.AI_DEFAULT_PROVIDER, settings.AI_FALLBACK_PROVIDER]):
        ok, var = provider_configured(name, settings)
        if not ok:
            providers[name] = _entry("not_configured", f"Missing environment variable: {var}.")
            continue
        provider = build_provider(name, settings)
        try:
            result = await provider.generate_text(
                system="You are a connectivity probe.", messages=[{"role": "user", "content": "Reply with OK."}],
                max_tokens=8,
            )
            providers[name] = _entry(
                "operational", "Provider completed a live test request.",
                model=result.model, sample_ok=bool(str(result.data).strip()),
            )
        except (AIProviderError, ConfigurationError) as exc:
            providers[name] = _entry("failed", f"Provider test request failed: {type(exc).__name__}.")
    checks["ai_providers"] = providers
    primary = providers.get(settings.AI_DEFAULT_PROVIDER, {})
    checks["ai_provider"] = _entry(primary.get("status", "not_configured"), primary.get("message", "Not configured."))

    # Embedding provider availability and dimension check
    embed_name = settings.AI_EMBEDDING_PROVIDER
    ok, var = provider_configured(embed_name, settings)
    if not ok:
        checks["embeddings"] = _entry("not_configured", f"Missing environment variable: {var}.")
    else:
        provider = build_provider(embed_name, settings)
        try:
            vector, _ = await provider.embed_query("dimension check")
            if len(vector) != settings.AI_EMBEDDING_DIMENSIONS:
                checks["embeddings"] = _entry(
                    "failed",
                    f"Embedding dimension mismatch: provider returned {len(vector)}, database expects {settings.AI_EMBEDDING_DIMENSIONS}.",
                )
            else:
                checks["embeddings"] = _entry(
                    "operational", "Embedding request succeeded with the expected dimension.",
                    provider=embed_name, dimensions=len(vector),
                )
        except (AIProviderError, ConfigurationError) as exc:
            checks["embeddings"] = _entry("failed", f"Embedding test request failed: {type(exc).__name__}.")

    required = ["backend_api", "database", "supabase_auth", "supabase_storage", "background_worker", "ai_provider", "embeddings"]
    overall = "operational" if all(checks[key]["status"] == "operational" for key in required) else "degraded"
    result = {
        "overall_status": overall,
        "environment": settings.APP_ENV,
        "checks": checks,
        "checked_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    _CACHE[cache_key] = (time.monotonic(), result)
    return result


def clear_cache() -> None:
    _CACHE.clear()
