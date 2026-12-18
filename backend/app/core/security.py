from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from jwt import PyJWKClient

from app.core.config import Settings
from app.core.exceptions import AppError, ConfigurationError, UnauthorizedError


@dataclass(frozen=True)
class AuthenticatedUser:
    id: str
    email: str | None = None
    role: str = "authenticated"


@lru_cache(maxsize=8)
def _jwks_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=300)


def _decode_key(token: str, settings: Settings) -> Any:
    header = jwt.get_unverified_header(token)
    alg = header.get("alg", "")
    if alg == "HS256":
        if not settings.SUPABASE_JWT_SECRET:
            raise ConfigurationError(
                "SUPABASE_JWT_SECRET is not configured for HS256 token verification."
            )
        return settings.SUPABASE_JWT_SECRET
    if alg not in ("RS256", "ES256", "ES384"):
        raise UnauthorizedError("Unsupported token signing algorithm.")
    jwks_url = settings.SUPABASE_JWKS_URL or (
        f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
        if settings.SUPABASE_URL
        else ""
    )
    if not jwks_url:
        raise ConfigurationError(
            "SUPABASE_JWKS_URL or SUPABASE_URL is required for asymmetric token verification."
        )
    try:
        signing_key = _jwks_client(jwks_url).get_signing_key_from_jwt(token)
    except Exception as exc:  # pragma: no cover - network dependent
        raise UnauthorizedError("Could not resolve token signing key.") from exc
    return signing_key.key


def verify_supabase_jwt(token: str, settings: Settings) -> AuthenticatedUser:
    """Verify a Supabase access token and extract the trusted user id from `sub`."""
    if not token:
        raise UnauthorizedError("Missing bearer token.")
    try:
        key = _decode_key(token, settings)
        options = {"verify_aud": False}
        payload = jwt.decode(
            token,
            key,
            algorithms=[jwt.get_unverified_header(token).get("alg", "HS256")],
            options=options,
        )
    except AppError:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("The session token has expired.") from exc
    except Exception as exc:
        raise UnauthorizedError("The session token is not valid.") from exc

    if settings.SUPABASE_URL:
        expected_iss = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"
        issuer = payload.get("iss")
        if issuer and issuer.rstrip("/") != expected_iss:
            raise UnauthorizedError("The session token issuer is not allowed.")
    aud = payload.get("aud")
    if aud not in (None, "authenticated") and not (
        isinstance(aud, str) and aud.startswith("authenticated")
    ):
        raise UnauthorizedError("The session token audience is not allowed.")
    role = payload.get("role", "authenticated")
    if role != "authenticated":
        raise UnauthorizedError("The session token role is not allowed.")
    sub = payload.get("sub")
    if not sub or not isinstance(sub, str):
        raise UnauthorizedError("The session token has no user subject.")
    return AuthenticatedUser(id=sub, email=payload.get("email"), role="authenticated")

