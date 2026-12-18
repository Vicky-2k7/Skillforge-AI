from __future__ import annotations

import asyncio
from datetime import UTC, datetime

from app.services.documents.extraction import extract_document
from app.workers.document_worker import DocumentWorker
from tests.conftest import create_subject_and_upload_pdf, make_image_pdf
from tests.fakes import FakeProvider


def run_worker(env, provider=None, worker_id="test-worker") -> bool:
    fake = provider or env.provider
    worker = DocumentWorker(
        env.settings, env.store, env.storage, worker_id,
        providers={"gemini": fake, "openai": fake},
    )
    return asyncio.run(worker.run_once())


def test_upload_and_worker_process_pdf_end_to_end(env) -> None:
    data = create_subject_and_upload_pdf(env, title="memory")
    assert data["upload"].status_code == 202, data["upload"].text
    upload = data["upload"].json()
    doc_id = upload["document"]["id"]
    assert upload["document"]["processing_status"] == "pending"
    assert upload["job"]["status"] == "pending"
    assert len(env.storage.objects) == 1

    worked = run_worker(env)
    assert worked is True
    assert run_worker(env) is False

    detail = env.client.get(f"/api/v1/documents/{doc_id}").json()
    document = detail["document"]
    assert document["processing_status"] == "completed"
    assert document["page_count"] == 2
    assert document["processed_at"] is not None
    assert document["embedding_provider"] == "fake"
    assert "Paging" in (document["summary_markdown"] or "") or "paging" in (document["summary_markdown"] or "").lower()
    assert detail["latest_job"]["status"] == "completed"
    assert detail["latest_job"]["progress_percent"] == 100
    assert len(detail["chapters"]) >= 1
    assert len(detail["topics"]) >= 1

    chunks = env.store.chunks
    assert len(chunks) >= 2
    assert all(len(c["embedding"]) == 1536 for c in chunks.values())
    assert any(c["page_number"] == 2 for c in chunks.values())
    assert any("Paging divides memory" in c["content"] for c in chunks.values())

    summary = env.store.insights[(env.store.profiles and next(iter(env.store.profiles)),
                                  doc_id, "summary", "full")]["payload"]
    assert "citations" in summary
    for citation in summary["citations"]:
        assert 1 <= citation["page_number"] <= 2

    assert "OutlineOutput" in env.provider.calls
    assert "embed" in env.provider.calls
    assert "SummaryOutput" in env.provider.calls
    usage_features = {row["feature"] for row in env.store.ai_usage}
    assert "document_intel" in usage_features
    assert "embedding" in usage_features
    assert env.store.heartbeats  # worker heartbeat recorded

    status = env.client.get(f"/api/v1/documents/{doc_id}/status").json()
    assert status["processing_status"] == "completed"
    assert status["progress_percent"] == 100


def test_worker_fails_honestly_for_pdf_without_text(env) -> None:
    data = create_subject_and_upload_pdf(env, pages=[""], title="blank")
    assert data["upload"].status_code == 202
    doc_id = data["upload"].json()["document"]["id"]
    assert run_worker(env) is True
    status = env.client.get(f"/api/v1/documents/{doc_id}/status").json()
    assert status["processing_status"] == "failed"
    assert "readable text" in (status["error_message"] or "").lower()
    assert env.client.get(f"/api/v1/documents/{doc_id}").json()["latest_job"]["status"] == "failed"


def test_worker_retries_transient_provider_failure_then_succeeds(env) -> None:
    failing = FakeProvider(fail_retryable=True)
    data = create_subject_and_upload_pdf(env, title="retry")
    doc_id = data["upload"].json()["document"]["id"]
    job_id = data["upload"].json()["job"]["id"]

    assert run_worker(env, provider=failing) is True
    job = env.store.jobs[job_id]
    assert job["status"] == "pending"
    assert job["attempt_count"] == 1
    assert job["next_run_at"] > datetime.now(UTC).isoformat()
    assert env.store.documents[doc_id]["processing_status"] == "pending"
    assert "provider" in (env.store.documents[doc_id]["error_message"] or "").lower()
    # Not claimable until the backoff time has passed.
    assert run_worker(env, provider=failing) is False

    env.store.jobs[job_id]["next_run_at"] = datetime.now(UTC).isoformat()
    assert run_worker(env) is True
    assert env.store.documents[doc_id]["processing_status"] == "completed"
    assert env.store.jobs[job_id]["status"] == "completed"


def test_worker_fails_when_embeddings_have_wrong_dimensions(env) -> None:
    env.settings.WORKER_MAX_ATTEMPTS = 1
    wrong = FakeProvider(wrong_dimensions=True)
    data = create_subject_and_upload_pdf(env, title="dimensions")
    upload = data["upload"].json()
    assert run_worker(env, provider=wrong) is True
    job = env.store.jobs[upload["job"]["id"]]
    assert job["status"] == "failed"
    assert "dimension mismatch" in (job["error_message"] or "").lower()
    doc = env.store.documents[upload["document"]["id"]]
    assert doc["processing_status"] == "failed"
    assert "dimension mismatch" in (doc["error_message"] or "").lower()


def test_worker_uses_ocr_for_image_only_pdf(env) -> None:
    subject = env.client.post("/api/v1/subjects", json={"name": "Scanned", "color_hex": "#2DD4BF"}).json()
    pdf = make_image_pdf()
    extracted = extract_document(pdf, "pdf")
    assert extracted.pages[0].needs_ocr is True
    response = env.client.post(
        "/api/v1/documents",
        data={"subject_id": subject["id"], "title": "scanned"},
        files={"file": ("scanned.pdf", pdf, "application/pdf")},
    )
    assert response.status_code == 202
    ocr_provider = FakeProvider(ocr_text="Scanned notes about paging and frames in memory.")
    assert run_worker(env, provider=ocr_provider) is True
    doc = env.client.get(f"/api/v1/documents/{response.json()['document']['id']}").json()["document"]
    assert doc["processing_status"] == "completed"
    assert doc["ocr_used"] is True
    assert "vision_ocr" in ocr_provider.calls
    contents = " ".join(c["content"] for c in env.store.chunks.values())
    assert "Scanned notes about paging" in contents
