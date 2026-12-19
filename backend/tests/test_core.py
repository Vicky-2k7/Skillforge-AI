from __future__ import annotations

import asyncio
import io
import zipfile

import pytest

from app.core.config import Settings
from app.core.exceptions import (
    AIProviderError,
    PayloadTooLargeError,
    UnauthorizedError,
    UnsupportedMediaTypeError,
)
from app.core.security import verify_supabase_jwt
from app.services.ai.interfaces import ProviderError
from app.services.ai.orchestrator import AIOrchestrator, estimate_cost
from app.services.ai.providers import _extract_json
from app.services.algorithms import (
    adaptive_difficulty,
    classify_weakness,
    sm2_update,
    update_mastery,
)
from app.services.documents.chunker import chunk_pages, estimate_tokens
from app.services.documents.extraction import extract_document
from app.services.documents.validation import sanitize_filename, validate_document_bytes
from app.services.intelligence import clean_citations
from app.services.tutor import TutorReplyStreamParser
from tests.conftest import SUPABASE_URL, USER_ID, make_pdf, make_token
from tests.fakes import FakeProvider


def test_jwt_verification_accepts_valid_token(settings: Settings) -> None:
    user = verify_supabase_jwt(make_token(), settings)
    assert user.id == USER_ID
    assert user.role == "authenticated"


def test_jwt_rejects_expired_token(settings: Settings) -> None:
    with pytest.raises(UnauthorizedError):
        verify_supabase_jwt(make_token(expires_in=-10), settings)


def test_jwt_rejects_wrong_signature(settings: Settings) -> None:
    with pytest.raises(UnauthorizedError):
        verify_supabase_jwt(make_token(secret="wrong-secret-key-0123456789abcdef"), settings)


def test_jwt_rejects_wrong_issuer(settings: Settings) -> None:
    with pytest.raises(UnauthorizedError):
        verify_supabase_jwt(make_token(issuer="https://evil.example.com/auth/v1"), settings)


def test_jwt_rejects_wrong_audience(settings: Settings) -> None:
    with pytest.raises(UnauthorizedError):
        verify_supabase_jwt(make_token(audience="anon"), settings)


def test_jwt_missing_secret_is_configuration_error() -> None:
    from app.core.exceptions import ConfigurationError

    cfg = Settings(_env_file=None, SUPABASE_URL=SUPABASE_URL, SUPABASE_JWT_SECRET="")
    with pytest.raises(ConfigurationError):
        verify_supabase_jwt(make_token(), cfg)


def test_validate_document_rejects_wrong_magic_bytes() -> None:
    with pytest.raises(UnsupportedMediaTypeError):
        validate_document_bytes("fake.pdf", b"not a pdf", "application/pdf", 1024, {"pdf"})
    with pytest.raises(UnsupportedMediaTypeError):
        validate_document_bytes("notes.txt", b"hello", "text/plain", 1024, {"pdf", "pptx", "docx"})
    with pytest.raises(PayloadTooLargeError):
        validate_document_bytes("big.pdf", b"%PDF-" + b"0" * 2048, "application/pdf", 1024, {"pdf"})


def test_validate_document_accepts_real_pdf() -> None:
    assert validate_document_bytes("sample.pdf", make_pdf(["Hello world."]), "application/pdf", 1024 * 1024, {"pdf"}) == "pdf"


def test_validate_document_rejects_zip_that_is_not_docx() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("hello.txt", "hi")
    with pytest.raises(UnsupportedMediaTypeError):
        validate_document_bytes("file.docx", buffer.getvalue(), None, 1024 * 1024, {"docx"})


def test_sanitize_filename_removes_traversal() -> None:
    assert sanitize_filename("../../evil name.pdf") == "evil_name.pdf"
    assert sanitize_filename("") == "file"


def test_extract_pdf_pages_and_clean_text() -> None:
    data = make_pdf(["First page about paging and frames.", "Second page about round robin scheduling."])
    extracted = extract_document(data, "pdf")
    assert extracted.page_count == 2
    assert "paging" in extracted.pages[0].text.lower()
    assert "round robin" in extracted.pages[1].text.lower()
    assert all(not page.needs_ocr for page in extracted.pages)


def test_extract_pdf_marks_image_only_page_for_ocr() -> None:
    from tests.conftest import make_image_pdf

    extracted = extract_document(make_image_pdf(), "pdf")
    assert extracted.page_count == 1
    assert extracted.pages[0].needs_ocr is True
    assert extracted.pages[0].image_png is not None


def test_extract_pptx_and_docx() -> None:
    from docx import Document
    from pptx import Presentation

    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[5])
    slide.shapes.title.text = "Operating systems"
    buffer = io.BytesIO()
    deck.save(buffer)
    extracted = extract_document(buffer.getvalue(), "pptx")
    assert extracted.page_count == 1
    assert "Operating systems" in extracted.pages[0].text

    doc = Document()
    doc.add_heading("Memory", level=1)
    doc.add_paragraph("Paging divides memory into pages.")
    buffer = io.BytesIO()
    doc.save(buffer)
    extracted = extract_document(buffer.getvalue(), "docx")
    assert extracted.page_count >= 1
    assert "Paging" in extracted.pages[0].text


def test_chunker_preserves_pages_and_overlap() -> None:
    long_text = " ".join(f"Sentence number {i} explains paging and memory frames clearly." for i in range(120))
    chunks = chunk_pages([(1, long_text), (2, "Round robin scheduling gives each process a time slice. " * 30)],
                         target_tokens=80, overlap_tokens=15)
    assert len(chunks) >= 2
    assert chunks[0].page_number == 1
    assert any(c.page_number == 2 for c in chunks)
    assert all(c.token_count == estimate_tokens(c.content) for c in chunks)
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))


def test_chunker_does_not_cross_chapter_boundary() -> None:
    chunks = chunk_pages([(1, "Chapter one content about paging. " * 20), (2, "Chapter two content about scheduling. " * 20)],
                         target_tokens=1000, overlap_tokens=20, chapter_start_pages={1, 2})
    assert any(c.page_number == 1 and c.page_end == 1 for c in chunks)
    assert any(c.page_number == 2 for c in chunks)


def test_sm2_update_rules() -> None:
    first = sm2_update(ease_factor=2.5, interval_days=1, repetition_number=0, quality=4)
    assert first["interval_days"] == 1
    assert first["repetition_number"] == 1
    second = sm2_update(ease_factor=first["ease_factor"], interval_days=first["interval_days"],
                        repetition_number=first["repetition_number"], quality=4)
    assert second["interval_days"] == 6
    assert second["repetition_number"] == 2
    third = sm2_update(ease_factor=second["ease_factor"], interval_days=second["interval_days"],
                       repetition_number=second["repetition_number"], quality=4)
    assert third["interval_days"] == round(6 * second["ease_factor"])
    failed = sm2_update(ease_factor=2.5, interval_days=10, repetition_number=3, quality=2)
    assert failed["interval_days"] == 1
    assert failed["repetition_number"] == 0
    assert failed["ease_factor"] < 2.5


def test_mastery_update_and_weakness() -> None:
    strong = update_mastery(None, topic_accuracy=1.0, difficulty="medium", correct_count=3, incorrect_count=0, tags=[])
    assert strong["mastery_score"] == 100.0
    assert strong["weakness_level"] == "none"
    weak = update_mastery(None, topic_accuracy=0.0, difficulty="medium", correct_count=0, incorrect_count=3, tags=["missing"])
    assert weak["mastery_score"] == 0.0
    assert weak["weakness_level"] == "critical"
    previous = {"mastery_score": 60.0, "attempts_count": 2, "correct_count": 2, "incorrect_count": 0,
                "streak_count": 1, "misconception_tags": []}
    mixed = update_mastery(previous, topic_accuracy=0.67, difficulty="medium", correct_count=2, incorrect_count=1, tags=[])
    assert 50 < mixed["mastery_score"] < 75
    assert mixed["weakness_level"] == "moderate"
    failing = update_mastery(None, topic_accuracy=0.0, difficulty="medium", correct_count=0, incorrect_count=3, tags=[])
    assert failing["weakness_level"] == "critical"
    assert classify_weakness(80, 2, 0.5) == "critical"
    assert classify_weakness(80, 2, 0.9) == "none"


def test_adaptive_difficulty_mapping() -> None:
    assert adaptive_difficulty(None) == "medium"
    assert adaptive_difficulty(30) == "easy"
    assert adaptive_difficulty(60) == "medium"
    assert adaptive_difficulty(90) == "hard"


def test_clean_citations_drops_forged_sources() -> None:
    chunks = [{"id": "c1", "page_number": 1, "page_end": 1, "content": "a"}, {"id": "c2", "page_number": 3, "page_end": 3, "content": "b"}]
    cleaned = clean_citations([
        {"page_number": 1, "chunk_id": "c1", "excerpt": "ok"},
        {"page_number": 99, "chunk_id": "forged", "excerpt": "bad"},
        {"page_number": 3, "chunk_id": None},
    ], chunks)
    assert [c["page_number"] for c in cleaned] == [1, 3]
    assert all(c["chunk_id"] != "forged" for c in cleaned)


def test_extract_json_handles_fenced_output() -> None:
    assert _extract_json('```json\n{"ok": true}\n```') == {"ok": True}
    assert _extract_json('prefix {"a": 1} suffix') == {"a": 1}
    with pytest.raises(ProviderError):
        _extract_json("no json here")


def test_tutor_reply_stream_parser_decodes_json_escapes_across_chunks() -> None:
    parser = TutorReplyStreamParser()
    output = ""
    for piece in ['{"reply":"Line 1\\n', 'quote: \\"yes\\"', ' and emoji \\u263a"}']:
        output += parser.feed(piece)
    assert output == 'Line 1\nquote: "yes" and emoji ☺'
    assert parser.complete is True


def test_orchestrator_rejects_embedding_dimension_mismatch(settings: Settings) -> None:
    provider = FakeProvider(wrong_dimensions=True)
    ai = AIOrchestrator(settings, providers={"gemini": provider})
    with pytest.raises(AIProviderError) as exc:
        asyncio.run(ai.embed_texts(feature="embedding", texts=["hello world"]))
    assert "dimension mismatch" in str(exc.value).lower()


def test_orchestrator_reports_missing_keys(settings: Settings) -> None:
    from app.core.exceptions import ConfigurationError

    ai = AIOrchestrator(settings, providers={})
    with pytest.raises(ConfigurationError) as exc:
        asyncio.run(ai.generate_text(feature="tutor", system="s", messages=[{"role": "user", "content": "hi"}]))
    assert "GEMINI_API_KEY" in str(exc.value)


def test_estimate_cost_non_negative() -> None:
    assert estimate_cost("gpt-4o-mini", 1000, 500) > 0
    assert estimate_cost("unknown-model", 1000, 500) == 0
