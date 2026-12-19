from __future__ import annotations

import sys
import time
from pathlib import Path
from types import SimpleNamespace

import jwt
import pymupdf
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.api import deps
from app.core.config import Settings
from app.core.rate_limit import rate_limiter
from app.main import create_app
from app.services.ai.orchestrator import AIOrchestrator
from app.services.diagnostics import clear_cache
from tests.fakes import FakeProvider, FakeStorage, MemoryStore

JWT_SECRET = "test-secret-key-for-unit-tests-only-0123456789"
SUPABASE_URL = "https://demo.supabase.co"
USER_ID = "11111111-1111-1111-1111-111111111111"


def make_token(user_id: str = USER_ID, *, secret: str = JWT_SECRET, issuer: str | None = None,
               audience: str = "authenticated", expires_in: int = 3600, role: str = "authenticated") -> str:
    now = int(time.time())
    payload = {
        "sub": user_id,
        "aud": audience,
        "role": role,
        "email": "learner@example.test",
        "iss": issuer if issuer is not None else f"{SUPABASE_URL}/auth/v1",
        "iat": now,
        "exp": now + expires_in,
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def make_pdf(pages: list[str]) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_textbox(pymupdf.Rect(50, 50, 550, 780), text, fontsize=11)
    data = doc.tobytes()
    doc.close()
    return data


def make_image_pdf() -> bytes:
    """A PDF with one page that has an image and no extractable text."""
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 120, 60), False)
    pix.clear_with(220)
    png = pix.tobytes("png")
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_image(pymupdf.Rect(50, 50, 450, 250), stream=png)
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    rate_limiter.reset()
    clear_cache()
    yield
    rate_limiter.reset()
    clear_cache()


@pytest.fixture
def settings() -> Settings:
    return Settings(
        _env_file=None,
        APP_ENV="test",
        LOG_LEVEL="WARNING",
        DATABASE_URL="",
        STORE_BACKEND="memory",
        SUPABASE_URL=SUPABASE_URL,
        SUPABASE_JWT_SECRET=JWT_SECRET,
        SUPABASE_STORAGE_BUCKET="study-materials",
        CORS_ORIGINS="http://localhost:5173",
        GEMINI_API_KEY="",
        OPENAI_API_KEY="",
        AI_DEFAULT_PROVIDER="gemini",
        AI_FALLBACK_PROVIDER="openai",
        AI_EMBEDDING_PROVIDER="gemini",
        AI_EMBEDDING_DIMENSIONS=1536,
        AI_DAILY_TOKEN_LIMIT_PER_USER=10_000_000,
        AI_DAILY_COST_LIMIT_USD_PER_USER=100.0,
        RATE_LIMIT_UPLOAD_PER_MINUTE=100,
        RATE_LIMIT_AI_PER_MINUTE=200,
        RATE_LIMIT_REQUESTS_PER_MINUTE=1000,
        DIAGNOSTIC_CACHE_SECONDS=0,
        WORKER_POLL_INTERVAL_SECONDS=1,
    )


@pytest.fixture
def store() -> MemoryStore:
    memory = MemoryStore()
    memory.add_user(USER_ID)
    return memory


@pytest.fixture
def provider() -> FakeProvider:
    return FakeProvider()


@pytest.fixture
def storage() -> FakeStorage:
    return FakeStorage()


@pytest.fixture
def token_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token()}"}


@pytest.fixture
def env(settings, store, provider, storage, token_headers):
    app = create_app(settings)
    app.dependency_overrides[deps.settings_dep] = lambda: settings
    app.dependency_overrides[deps.get_store] = lambda: store
    app.dependency_overrides[deps.get_storage] = lambda: storage

    def _get_ai(user=Depends(deps.get_current_user), current_store=Depends(deps.get_store)):
        return AIOrchestrator(
            settings, store=current_store, user_id=user.id,
            providers={"gemini": provider, "openai": provider},
        )

    app.dependency_overrides[deps.get_ai] = _get_ai
    client = TestClient(app, headers=token_headers)
    with client:
        yield SimpleNamespace(
            client=client, app=app, settings=settings, store=store,
            provider=provider, storage=storage, headers=token_headers,
        )


def create_subject_and_upload_pdf(env, pages: list[str] | None = None, *, title: str = "sample",
                                  filename: str = "sample.pdf") -> dict:
    subject = env.client.post("/api/v1/subjects", json={"name": f"Subject {title}", "color_hex": "#2DD4BF"})
    assert subject.status_code == 201, subject.text
    pdf = make_pdf(pages if pages is not None else [
        "Chapter 1: Memory Systems\n\nPaging divides memory into fixed-size pages. A page table maps virtual pages to physical frames. The translation lookaside buffer caches recent translations.",
        "Chapter 2: Scheduling\n\nRound robin scheduling gives each process a fixed time slice. A context switch saves the state of the running process. Formula: T = Q * n",
    ])
    response = env.client.post(
        "/api/v1/documents",
        data={"subject_id": subject.json()["id"], "title": title},
        files={"file": (filename, pdf, "application/pdf")},
    )
    return {"subject": subject.json(), "upload": response}
