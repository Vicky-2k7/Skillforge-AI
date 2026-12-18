from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"
BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables (and optional .env files)."""

    model_config = SettingsConfigDict(
        env_file=(str(BACKEND_ENV), str(ROOT_ENV)),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Application
    APP_NAME: str = "SkillForge AI"
    APP_ENV: str = "development"
    LOG_LEVEL: str = "INFO"
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = "http://localhost:5173"

    # Store backend: "postgres" uses DATABASE_URL. "memory" exists only for local tests/demo.
    STORE_BACKEND: str = "postgres"
    DB_ENFORCE_RLS_ROLE: bool = True

    # Supabase (backend-only)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""
    SUPABASE_JWKS_URL: str = ""
    SUPABASE_STORAGE_BUCKET: str = "study-materials"
    DATABASE_URL: str = ""

    # AI providers (backend-only)
    AI_DEFAULT_PROVIDER: str = "gemini"
    AI_FALLBACK_PROVIDER: str = "openai"
    AI_EMBEDDING_PROVIDER: str = "gemini"
    AI_EMBEDDING_DIMENSIONS: int = 1536
    AI_REQUEST_TIMEOUT_SECONDS: int = 60
    AI_MAX_OUTPUT_TOKENS: int = 4096

    GEMINI_API_KEY: str = ""
    GEMINI_CHAT_MODEL: str = "gemini-2.5-flash"
    GEMINI_STRUCTURED_MODEL: str = "gemini-2.5-flash"
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"

    OPENAI_API_KEY: str = ""
    OPENAI_CHAT_MODEL: str = "gpt-4o-mini"
    OPENAI_STRUCTURED_MODEL: str = "gpt-4o-mini"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-3-small"
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"
    GEMINI_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta"

    # Document processing & worker
    MAX_UPLOAD_SIZE_MB: int = 25
    ALLOWED_DOCUMENT_EXTENSIONS: str = "pdf,pptx,docx"
    CHUNK_TARGET_TOKENS: int = 550
    CHUNK_OVERLAP_TOKENS: int = 80
    OCR_ENABLED: bool = True
    OCR_TEXT_MIN_CHARS_PER_PAGE: int = 40
    WORKER_POLL_INTERVAL_SECONDS: int = 3
    WORKER_LEASE_SECONDS: int = 300
    WORKER_MAX_ATTEMPTS: int = 3
    WORKER_HEARTBEAT_INTERVAL_SECONDS: int = 10
    WORKER_ID: str = ""

    # Security, quotas & rate limiting
    SIGNED_URL_TTL_SECONDS: int = 900
    RATE_LIMIT_REQUESTS_PER_MINUTE: int = 60
    RATE_LIMIT_UPLOAD_PER_MINUTE: int = 10
    RATE_LIMIT_AI_PER_MINUTE: int = 12
    AI_DAILY_TOKEN_LIMIT_PER_USER: int = 250000
    AI_DAILY_COST_LIMIT_USD_PER_USER: float = 2.00
    DIAGNOSTIC_CACHE_SECONDS: int = 30

    @property
    def cors_origins(self) -> list[str]:
        return [item.strip() for item in self.CORS_ORIGINS.split(",") if item.strip()]

    @property
    def allowed_extensions(self) -> set[str]:
        return {item.strip().lower() for item in self.ALLOWED_DOCUMENT_EXTENSIONS.split(",") if item.strip()}

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.lower() == "production"

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
