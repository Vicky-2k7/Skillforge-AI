from __future__ import annotations

import asyncio
from datetime import date, timedelta

import pytest

from app.services.ai.orchestrator import AIOrchestrator
from app.services.tutor import stream_message
from app.workers.document_worker import DocumentWorker
from tests.conftest import USER_ID, create_subject_and_upload_pdf, make_pdf, make_token


def _process(env, provider=None) -> bool:
    fake = provider or env.provider
    worker = DocumentWorker(env.settings, env.store, env.storage, "api-test-worker",
                            providers={"gemini": fake, "openai": fake})
    return asyncio.run(worker.run_once())


def ready_document(env, *, title="memory") -> dict:
    data = create_subject_and_upload_pdf(env, title=title)
    assert data["upload"].status_code == 202, data["upload"].text
    assert _process(env) is True
    doc = env.client.get(f"/api/v1/documents/{data['upload'].json()['document']['id']}").json()
    assert doc["document"]["processing_status"] == "completed"
    return {"subject": data["subject"], "document": doc["document"], "detail": doc}


def test_health_reports_missing_database_configuration(env) -> None:
    response = env.client.get("/api/v1/health")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "needs_configuration"
    assert body["database"] == "not_configured"
    assert body["error"]["code"] == "SERVICE_NOT_CONFIGURED"


def test_auth_is_required_and_errors_use_envelope(env) -> None:
    response = env.client.get("/api/v1/subjects", headers={"Authorization": "Bearer bad"})
    assert response.status_code == 401
    body = response.json()
    assert body["error"]["code"] == "UNAUTHORIZED"
    assert body["error"]["request_id"]
    missing = env.client.get("/api/v1/subjects", headers={"Authorization": ""})
    assert missing.status_code == 401


def test_profile_and_preferences_persist(env) -> None:
    me = env.client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["profile"]["email"] == "learner@example.test"
    updated = env.client.patch("/api/v1/auth/profile", json={"full_name": "Ada Lovelace", "timezone": "Asia/Kolkata"})
    assert updated.status_code == 200
    assert updated.json()["profile"]["full_name"] == "Ada Lovelace"
    prefs = env.client.patch("/api/v1/auth/preferences", json={
        "daily_study_goal_minutes": 60, "preferred_quiz_difficulty": "hard", "tutor_hint_strictness": "concise",
    })
    assert prefs.status_code == 200
    assert prefs.json()["preferences"]["daily_study_goal_minutes"] == 60
    assert env.client.patch("/api/v1/auth/preferences", json={"daily_study_goal_minutes": 2}).status_code == 422


def test_subject_crud_and_ownership(env) -> None:
    created = env.client.post("/api/v1/subjects", json={"name": "Operating Systems", "color_hex": "#2DD4BF"})
    assert created.status_code == 201
    subject = created.json()
    assert subject["document_count"] == 0 and subject["topic_count"] == 0
    duplicate = env.client.post("/api/v1/subjects", json={"name": "operating systems", "color_hex": "#2DD4BF"})
    assert duplicate.status_code == 409
    updated = env.client.patch(f"/api/v1/subjects/{subject['id']}", json={"name": "OS", "description": "Memory"})
    assert updated.status_code == 200 and updated.json()["name"] == "OS"
    assert env.client.get("/api/v1/subjects").json()["total"] == 1
    assert env.client.get(f"/api/v1/subjects/{subject['id']}").json()["name"] == "OS"
    # Another user's token cannot read this subject.
    other = env.client.get(f"/api/v1/subjects/{subject['id']}",
                           headers={"Authorization": f"Bearer {make_token('22222222-2222-2222-2222-222222222222')}"})
    assert other.status_code == 404
    assert env.client.delete(f"/api/v1/subjects/{subject['id']}").status_code == 204
    assert env.client.get(f"/api/v1/subjects/{subject['id']}").status_code == 404


def test_upload_validation_duplicate_cleanup_and_delete(env) -> None:
    subject = env.client.post("/api/v1/subjects", json={"name": "OS", "color_hex": "#2DD4BF"}).json()
    pdf = make_pdf(["Paging divides memory into pages. A page table maps pages to frames."])
    bad_ext = env.client.post("/api/v1/documents", data={"subject_id": subject["id"]},
                              files={"file": ("notes.txt", b"hello", "text/plain")})
    assert bad_ext.status_code == 415
    bad_bytes = env.client.post("/api/v1/documents", data={"subject_id": subject["id"]},
                                files={"file": ("fake.pdf", b"not really a pdf", "application/pdf")})
    assert bad_bytes.status_code == 415
    first = env.client.post("/api/v1/documents", data={"subject_id": subject["id"]},
                            files={"file": ("memory.pdf", pdf, "application/pdf")})
    assert first.status_code == 202
    doc_id = first.json()["document"]["id"]
    assert len(env.storage.objects) == 1
    # Same bytes in same subject -> duplicate, no orphan storage object left behind.
    duplicate = env.client.post("/api/v1/documents", data={"subject_id": subject["id"]},
                                files={"file": ("memory-again.pdf", pdf, "application/pdf")})
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "DUPLICATE_DOCUMENT"
    assert len(env.storage.objects) == 1
    # Cannot start a second process job while pending.
    conflict = env.client.post(f"/api/v1/documents/{doc_id}/process")
    assert conflict.status_code == 409
    # Preview URL and file proxy use real stored bytes.
    url = env.client.get(f"/api/v1/documents/{doc_id}/download-url").json()
    assert url["signed_url"].startswith("https://storage.test/signed/")
    assert url["expires_in_seconds"] == 900
    file_resp = env.client.get(f"/api/v1/documents/{doc_id}/file")
    assert file_resp.status_code == 200
    assert file_resp.content.startswith(b"%PDF-")
    # Delete removes DB row and storage object.
    assert env.client.delete(f"/api/v1/documents/{doc_id}").status_code == 204
    assert len(env.storage.objects) == 0
    assert env.client.get(f"/api/v1/documents/{doc_id}").status_code == 404


def test_document_list_filters_and_reprocess(env) -> None:
    ready = ready_document(env)
    doc_id = ready["document"]["id"]
    subject_id = ready["subject"]["id"]
    items = env.client.get(f"/api/v1/documents?subject_id={subject_id}").json()
    assert items["total"] == 1
    assert env.client.get("/api/v1/documents?processing_status=completed").json()["total"] == 1
    assert env.client.get("/api/v1/documents?processing_status=failed").json()["total"] == 0
    assert env.client.get("/api/v1/documents?search=memory").json()["total"] == 1
    assert env.client.get("/api/v1/documents?search=nothing").json()["total"] == 0
    again = env.client.post(f"/api/v1/documents/{doc_id}/process", json={"job_type": "reembed_document"})
    assert again.status_code == 202
    assert again.json()["job"]["status"] == "pending"
    assert env.client.get(f"/api/v1/documents/{doc_id}/status").json()["processing_status"] == "pending"


def test_diagnostics_reports_honest_states_without_secrets(env) -> None:
    ready_document(env)
    _process(env)  # records a fresh heartbeat
    response = env.client.get("/api/v1/diagnostics")
    assert response.status_code == 200
    body = response.json()
    checks = body["checks"]
    assert body["overall_status"] == "degraded"  # AI keys are genuinely missing in tests
    assert checks["backend_api"]["status"] == "operational"
    assert checks["database"]["status"] == "operational"
    assert checks["supabase_auth"]["status"] == "operational"
    assert checks["supabase_storage"]["status"] == "operational"
    assert checks["background_worker"]["status"] == "operational"
    assert checks["ai_provider"]["status"] == "not_configured"
    assert "GEMINI_API_KEY" in checks["ai_providers"]["gemini"]["message"]
    assert checks["embeddings"]["status"] == "not_configured"
    text = response.text
    assert env.settings.SUPABASE_JWT_SECRET not in text
    assert env.headers["Authorization"].split(" ")[1] not in text


def test_document_intelligence_tools_persist_and_cache(env) -> None:
    ready = ready_document(env)
    doc_id = ready["document"]["id"]
    summary = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/summary")
    assert summary.status_code == 200, summary.text
    body = summary.json()
    assert body["cached"] is True  # worker already generated and persisted the summary
    calls_before = len(env.provider.calls)
    assert env.client.post(f"/api/v1/documents/{doc_id}/intelligence/summary").json()["cached"] is True
    assert len(env.provider.calls) == calls_before
    regenerated = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/summary", json={"regenerate": True})
    assert regenerated.status_code == 200
    assert regenerated.json()["cached"] is False
    assert "Paging" in regenerated.json()["summary_markdown"] or "paging" in regenerated.json()["summary_markdown"].lower()
    assert regenerated.json()["citations"]

    for tool in ("chapter-summary", "keywords", "glossary", "formulas", "tables", "concept-map", "knowledge-gaps"):
        resp = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/{tool}")
        assert resp.status_code == 200, f"{tool}: {resp.text}"
    assert env.client.post(f"/api/v1/documents/{doc_id}/intelligence/keywords").json()["cached"] is True
    assert env.client.post(f"/api/v1/documents/{doc_id}/intelligence/nope").status_code == 400

    guide = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/study-guide")
    assert guide.status_code == 200
    assert "Key ideas" in guide.json()["content_markdown"]
    fetched = env.client.get(f"/api/v1/documents/{doc_id}/study-guide").json()
    assert fetched["id"] == guide.json()["id"]
    edited = env.client.put(f"/api/v1/documents/{doc_id}/study-guide", json={
        "title": "My edited guide", "content_markdown": "# My edited guide\n\nEdited notes.", "structured_sections": [],
    })
    assert edited.status_code == 200
    assert env.client.get(f"/api/v1/documents/{doc_id}/study-guide").json()["title"] == "My edited guide"

    generated_cards = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/flashcards", json={"count": 3})
    assert generated_cards.status_code == 200
    assert len(generated_cards.json()["cards"]) == 3
    manual = env.client.post(f"/api/v1/documents/{doc_id}/flashcards", json={"front": "TLB?", "back": "Translation cache.", "source_page": 1})
    assert manual.status_code == 201
    card_id = manual.json()["id"]
    assert len(env.client.get(f"/api/v1/documents/{doc_id}/flashcards").json()["items"]) == 4
    edited_card = env.client.patch(f"/api/v1/flashcards/{card_id}", json={"front": "What is the TLB?", "back": "A translation cache."})
    assert edited_card.json()["front"] == "What is the TLB?"
    assert env.client.delete(f"/api/v1/flashcards/{card_id}").status_code == 204
    assert env.client.delete(f"/api/v1/flashcards/{card_id}").status_code == 404

    overview = env.client.get(f"/api/v1/documents/{doc_id}/intelligence").json()
    assert overview["chapter_count"] >= 1 and overview["topic_count"] >= 1
    assert overview["chunk_count"] >= 2
    assert overview["study_guide"]["title"] == "My edited guide"
    assert overview["flashcard_count"] == 3
    types = {item["insight_type"] for item in overview["insights"]}
    assert {"summary", "chapter_summary", "keywords", "glossary"} <= types
    # Regenerating uses persisted insight rows -> no duplicate rows for same key.
    assert len([i for i in overview["insights"] if i["insight_type"] == "summary"]) == 1


def test_ask_your_pdf_is_grounded_and_honest(env) -> None:
    ready = ready_document(env)
    doc_id = ready["document"]["id"]
    supported = env.client.post(f"/api/v1/documents/{doc_id}/ask", json={"question": "What does round robin scheduling do?"})
    assert supported.status_code == 200, supported.text
    body = supported.json()
    assert body["sufficient_information"] is True
    assert "round robin" in body["answer_markdown"].lower()
    assert body["citations"]
    assert body["citations"][0]["page_number"] == 2
    assert body["citations"][0]["chunk_id"] in env.store.chunks

    unsupported = env.client.post(f"/api/v1/documents/{doc_id}/ask", json={"question": "Who won the football world cup?"})
    assert unsupported.status_code == 200
    body2 = unsupported.json()
    assert body2["sufficient_information"] is False
    assert body2["citations"] == []
    assert "does not contain enough information" in body2["answer_markdown"].lower()


def test_explain_passage_and_compare_documents(env) -> None:
    ready = ready_document(env)
    doc_id = ready["document"]["id"]
    explained = env.client.post(f"/api/v1/documents/{doc_id}/explain-passage", json={
        "passage": "A page table maps virtual pages to physical frames.", "style": "simpler",
    })
    assert explained.status_code == 200
    assert explained.json()["grounded_in_document"] is True
    assert explained.json()["explanation_markdown"]
    assert all(1 <= c["page_number"] <= 2 for c in explained.json()["citations"])

    # Second processed document in the same subject.
    pdf = make_pdf(["Routing forwards packets between networks. A router uses a routing table to choose a path."])
    upload = env.client.post("/api/v1/documents", data={"subject_id": ready["subject"]["id"], "title": "networking"},
                             files={"file": ("networking.pdf", pdf, "application/pdf")})
    assert upload.status_code == 202
    assert _process(env) is True
    second_id = upload.json()["document"]["id"]
    compared = env.client.post(f"/api/v1/documents/{doc_id}/compare", json={"document_b_id": second_id})
    assert compared.status_code == 200, compared.text
    data = compared.json()
    assert data["document_b"]["title"] == "networking"
    assert data["similarities"] and data["differences"]
    assert data["id"] in env.store.comparisons
    same = env.client.post(f"/api/v1/documents/{doc_id}/compare", json={"document_b_id": doc_id})
    assert same.status_code == 400


def test_ready_gate_blocks_unprocessed_documents(env) -> None:
    data = create_subject_and_upload_pdf(env, title="pending")
    doc_id = data["upload"].json()["document"]["id"]
    blocked = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/summary")
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "DOCUMENT_NOT_READY"
    assert env.client.post(f"/api/v1/documents/{doc_id}/ask", json={"question": "What is paging?"}).status_code == 409
    quiz = env.client.post("/api/v1/quizzes/generate", json={
        "subject_id": data["subject"]["id"], "document_id": doc_id, "question_count": 2,
    })
    assert quiz.status_code == 400


def test_quiz_generate_submit_grade_and_history(env) -> None:
    ready = ready_document(env)
    subject_id = ready["subject"]["id"]
    doc_id = ready["document"]["id"]
    generated = env.client.post("/api/v1/quizzes/generate", json={
        "subject_id": subject_id, "document_id": doc_id, "difficulty": "medium",
        "quiz_type": "mixed", "question_count": 3, "title": "Memory check",
    })
    assert generated.status_code == 201, generated.text
    quiz = generated.json()
    quiz_set = quiz["quiz_set"]
    questions = quiz["questions"]
    assert quiz_set["title"] == "Memory check"
    assert len(questions) == 3
    types = [q["question_type"] for q in questions]
    assert types == ["mcq", "short_answer", "mcq"]
    # Correct answers and explanations must never be returned before submission.
    for question in questions:
        assert "correct_answer" not in question
        assert "explanation" not in question
    public = env.client.get(f"/api/v1/quizzes/{quiz_set['id']}").json()
    for question in public["questions"]:
        assert "correct_answer" not in question and "explanation" not in question
    assert env.client.get(f"/api/v1/quizzes/{quiz_set['id']}/attempts").json()["total"] == 0

    started = env.client.post(f"/api/v1/quizzes/{quiz_set['id']}/attempts")
    assert started.status_code == 201
    attempt = started.json()["attempt"]
    attempt_id = attempt["id"]
    assert attempt["status"] == "in_progress"
    # Not evaluated yet -> detail is refused.
    assert env.client.get(f"/api/v1/quizzes/attempts/{attempt_id}").status_code == 400

    answers = {qid: row for qid, row in env.store.quiz_answers.items() if row["quiz_set_id"] == quiz_set["id"]}
    short_q = next(q for q in questions if q["question_type"] == "short_answer")
    mcqs = [q for q in questions if q["question_type"] == "mcq"]
    reference = answers[short_q["id"]]["correct_answer"]
    submitted = env.client.post(f"/api/v1/quizzes/attempts/{attempt_id}/submit", json={
        "duration_seconds": 120,
        "responses": [
            {"question_id": mcqs[0]["id"], "user_answer": "A", "response_time_seconds": 20},
            {"question_id": short_q["id"], "user_answer": reference, "response_time_seconds": 50},
            {"question_id": mcqs[1]["id"], "user_answer": "B", "response_time_seconds": 15},
        ],
    })
    assert submitted.status_code == 200, submitted.text
    result = submitted.json()
    assert result["attempt"]["status"] == "evaluated"
    assert result["attempt"]["correct_count"] == 2.0
    assert result["attempt"]["score_percentage"] == 66.67
    assert result["attempt"]["duration_seconds"] == 120
    evaluated = {row["question_id"]: row for row in result["responses_evaluated"]}
    assert evaluated[mcqs[0]["id"]]["is_correct"] is True
    assert evaluated[short_q["id"]]["is_correct"] is True
    assert evaluated[mcqs[1]["id"]]["is_correct"] is False
    assert evaluated[mcqs[1]["id"]]["correct_answer"] == "A"
    assert evaluated[mcqs[1]["id"]]["explanation"]
    assert result["updated_topic_mastery"]
    assert 0 < result["updated_topic_mastery"][0]["mastery_score"] < 100
    assert result["scheduled_revisions"]  # below 75% schedules a high-priority revision

    # Atomic/duplicate submission is refused.
    again = env.client.post(f"/api/v1/quizzes/attempts/{attempt_id}/submit", json={
        "responses": [{"question_id": questions[0]["id"], "user_answer": "A"}],
    })
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "QUIZ_ATTEMPT_ALREADY_SUBMITTED"

    # Reopening the evaluated attempt still returns the full persisted result.
    detail = env.client.get(f"/api/v1/quizzes/attempts/{attempt_id}").json()
    assert detail["attempt"]["score_percentage"] == 66.67
    assert len(detail["breakdown"]) == 3
    assert all(row["correct_answer"] and row["explanation"] for row in detail["breakdown"])
    history = env.client.get(f"/api/v1/quizzes/{quiz_set['id']}/attempts").json()["items"]
    assert len(history) == 1 and history[0]["id"] == attempt_id
    listed = env.client.get("/api/v1/quizzes").json()["items"]
    assert listed[0]["attempts_count"] == 1 and listed[0]["best_score"] == 66.67

    # Partial short answer is graded with a score of 0.5.
    started2 = env.client.post(f"/api/v1/quizzes/{quiz_set['id']}/attempts").json()["attempt"]
    partial_text = " ".join(reference.split()[: max(1, len(reference.split()) // 2)])
    second = env.client.post(f"/api/v1/quizzes/attempts/{started2['id']}/submit", json={
        "responses": [
            {"question_id": mcqs[0]["id"], "user_answer": "C"},
            {"question_id": short_q["id"], "user_answer": partial_text},
            {"question_id": mcqs[1]["id"], "user_answer": "A"},
        ],
    })
    assert second.status_code == 200, second.text
    partial_row = next(r for r in second.json()["responses_evaluated"] if r["question_id"] == short_q["id"])
    assert partial_row["score_awarded"] in (0.0, 0.5, 1.0)
    assert partial_row["ai_feedback"]
    assert env.client.post(f"/api/v1/quizzes/attempts/{started2['id']}/submit", json={
        "responses": [{"question_id": mcqs[0]["id"], "user_answer": "A"}],
    }).status_code == 409


def test_short_answer_grading_labels(env) -> None:
    # Direct grading check with the scripted test provider.
    from app.services.ai.orchestrator import AIOrchestrator
    from app.services.ai.schemas import ShortAnswerEvaluation
    from app.services.quizzes import _evaluate_short_answer

    ready = ready_document(env)
    ai = AIOrchestrator(env.settings, store=env.store, user_id=next(iter(env.store.profiles)),
                        providers={"gemini": env.provider, "openai": env.provider})
    question = {"prompt": "Explain paging.", "source_page_numbers": [1]}
    answer = {"correct_answer": "Paging divides memory into fixed size pages.", "grading_rubric": "", "explanation": ""}
    good, provider, _model = asyncio.run(_evaluate_short_answer(ai, question, answer, "Paging divides memory into fixed size pages"))
    assert isinstance(good, ShortAnswerEvaluation)
    assert good.score_awarded == 1.0 and good.is_correct is True
    assert provider == "fake"
    partial, _, _ = asyncio.run(_evaluate_short_answer(ai, question, answer, "memory pages are used"))
    assert partial.score_awarded == 0.5 and partial.is_correct is False
    bad, _, _ = asyncio.run(_evaluate_short_answer(ai, question, answer, "scheduling time slices"))
    assert bad.score_awarded == 0.0 and bad.is_correct is False
    _ = ready


def test_socratic_tutor_multi_turn_hints_and_citations(env) -> None:
    ready = ready_document(env)
    subject_id = ready["subject"]["id"]
    doc_id = ready["document"]["id"]
    created = env.client.post("/api/v1/tutor/sessions", json={
        "subject_id": subject_id, "document_id": doc_id, "mode": "socratic",
        "initial_question": "How does paging work?",
    })
    assert created.status_code == 201, created.text
    body = created.json()
    session_id = body["session"]["id"]
    messages = body["messages"]
    assert len(messages) == 2
    assert messages[0]["role"] == "student" and messages[0]["content"] == "How does paging work?"
    first_reply = messages[1]
    assert first_reply["role"] == "tutor"
    assert first_reply["is_hint"] is False
    # Socratic first turn must guide, not dump the final answer.
    assert "?" in first_reply["content"]
    assert "correct." not in first_reply["content"].lower()
    assert first_reply["source_citations"]

    second = env.client.post(f"/api/v1/tutor/sessions/{session_id}/messages", json={
        "content": "Pages are fixed-size blocks mapped into frames by the page table.",
    })
    assert second.status_code == 201, second.text
    reply = second.json()["tutor_message"]
    assert "pages" in reply["content"].lower() or "correct" in reply["content"].lower()
    assert second.json()["session"]["understanding_level"] in ("developing", "verified")
    history = env.client.get(f"/api/v1/tutor/sessions/{session_id}").json()
    assert len(history["messages"]) == 4
    assert [m["sequence_number"] for m in history["messages"]] == [1, 2, 3, 4]

    hint = env.client.post(f"/api/v1/tutor/sessions/{session_id}/hints", json={"target_hint_level": 3})
    assert hint.status_code == 201, hint.text
    assert hint.json()["hint_message"]["is_hint"] is True
    assert hint.json()["hint_message"]["hint_level"] == 3
    assert "Hint 3" in hint.json()["hint_message"]["content"]

    sessions = env.client.get("/api/v1/tutor/sessions").json()["items"]
    assert len(sessions) == 1 and sessions[0]["id"] == session_id
    patched = env.client.patch(f"/api/v1/tutor/sessions/{session_id}", json={"status": "completed"})
    assert patched.status_code == 200 and patched.json()["status"] == "completed"
    closed = env.client.post(f"/api/v1/tutor/sessions/{session_id}/messages", json={"content": "One more thing"})
    assert closed.status_code == 400
    # Subject/document mismatches are refused.
    wrong = env.client.post("/api/v1/tutor/sessions", json={"subject_id": subject_id, "document_id": "no-such-doc"})
    assert wrong.status_code == 404
    bad_topic = env.client.post("/api/v1/tutor/sessions", json={"subject_id": subject_id, "topic_id": "missing"})
    assert bad_topic.status_code == 404


def test_tutor_sse_stream_saves_only_a_complete_validated_turn(env) -> None:
    ready = ready_document(env)
    created = env.client.post("/api/v1/tutor/sessions", json={
        "subject_id": ready["subject"]["id"], "document_id": ready["document"]["id"], "mode": "socratic",
    })
    assert created.status_code == 201, created.text
    session_id = created.json()["session"]["id"]

    with env.client.stream(
        "POST", f"/api/v1/tutor/sessions/{session_id}/messages/stream", json={"content": "How does paging work?"}
    ) as response:
        assert response.status_code == 200
        assert "text/event-stream" in response.headers["content-type"]
        events = "".join(response.iter_text())
    assert "event: start" in events
    assert "event: delta" in events
    assert "event: complete" in events
    history = env.client.get(f"/api/v1/tutor/sessions/{session_id}").json()
    assert [message["role"] for message in history["messages"]] == ["student", "tutor"]
    assert "fixed-size" in history["messages"][1]["content"].lower()

    failed_session = env.client.post("/api/v1/tutor/sessions", json={"subject_id": ready["subject"]["id"]})
    failed_id = failed_session.json()["session"]["id"]
    env.provider.fail_retryable = True
    with env.client.stream(
        "POST", f"/api/v1/tutor/sessions/{failed_id}/messages/stream", json={"content": "Explain the topic."}
    ) as response:
        failed_events = "".join(response.iter_text())
    env.provider.fail_retryable = False
    assert "event: error" in failed_events
    failed_history = env.client.get(f"/api/v1/tutor/sessions/{failed_id}").json()
    assert failed_history["messages"] == []


def test_tutor_sse_cancellation_discards_partial_turn(env) -> None:
    subject = env.client.post("/api/v1/subjects", json={"name": "Cancellation test"}).json()
    session = env.client.post("/api/v1/tutor/sessions", json={"subject_id": subject["id"]}).json()["session"]

    async def interrupted_stream(*, system, user, schema, temperature=0.2, max_tokens=None):
        yield '{"reply":"A partial response'
        await asyncio.Future()

    env.provider.stream_structured = interrupted_stream
    ai = AIOrchestrator(
        env.settings, store=env.store, user_id=USER_ID,
        providers={"gemini": env.provider, "openai": env.provider},
    )

    async def cancel_after_first_delta() -> None:
        delta_received = asyncio.Event()

        async def consume() -> None:
            async for event in stream_message(env.store, ai, USER_ID, session["id"], "Explain this topic"):
                if event["event"] == "delta":
                    delta_received.set()

        task = asyncio.create_task(consume())
        await asyncio.wait_for(delta_received.wait(), timeout=1)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(cancel_after_first_delta())
    messages = asyncio.run(env.store.list_tutor_messages(USER_ID, session["id"]))
    assert messages == []


def test_analytics_weakness_and_revision_flow(env) -> None:
    ready = ready_document(env)
    subject_id = ready["subject"]["id"]
    doc_id = ready["document"]["id"]
    before = env.client.get("/api/v1/analytics/overview").json()
    assert before["has_activity"] is False
    assert before["quizzes_completed"] == 0
    assert env.client.get("/api/v1/analytics/weak-topics").json()["items"] == []

    # One weak quiz attempt creates real mastery, weakness and revision data.
    generated = env.client.post("/api/v1/quizzes/generate", json={
        "subject_id": subject_id, "document_id": doc_id, "difficulty": "medium", "quiz_type": "mcq", "question_count": 2,
    }).json()
    quiz_set_id = generated["quiz_set"]["id"]
    attempt = env.client.post(f"/api/v1/quizzes/{quiz_set_id}/attempts").json()["attempt"]
    submitted = env.client.post(f"/api/v1/quizzes/attempts/{attempt['id']}/submit", json={
        "duration_seconds": 300,
        "responses": [{"question_id": q["id"], "user_answer": "B"} for q in generated["questions"]],
    })
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["attempt"]["score_percentage"] == 0.0
    tasks = submitted.json()["scheduled_revisions"]
    assert len(tasks) == 1
    assert tasks[0]["title"].startswith("Review ")
    assert tasks[0]["priority"] == 1
    assert tasks[0]["scheduled_for"] == (date.today() + timedelta(days=1)).isoformat()

    overview = env.client.get("/api/v1/analytics/overview").json()
    assert overview["has_activity"] is True
    assert overview["quizzes_completed"] == 1
    assert overview["total_study_minutes"] == 5
    assert overview["overall_mastery_score"] == 0.0
    assert overview["due_revisions_count"] == 0  # scheduled for tomorrow
    assert overview["active_subjects_count"] == 1
    trends = env.client.get("/api/v1/analytics/trends?window=7d").json()
    assert len(trends["points"]) == 7
    assert trends["points"][-1]["quizzes_taken"] == 1
    assert env.client.get("/api/v1/analytics/trends?window=1y").status_code == 400
    topics = env.client.get("/api/v1/analytics/topics").json()["items"]
    assert topics and topics[0]["mastery_score"] == 0.0
    weak = env.client.get("/api/v1/analytics/weak-topics?severity=critical").json()["items"]
    assert len(weak) == 1
    assert weak[0]["weakness_level"] == "critical"
    assert weak[0]["recommended_action"] == "tutor"

    # Revision buckets and SM-2 completion.
    upcoming = env.client.get("/api/v1/revision/upcoming").json()
    assert len(upcoming["upcoming"]) == 1
    task_id = upcoming["upcoming"][0]["id"]
    completed = env.client.post(f"/api/v1/revision/{task_id}/complete", json={"recall_quality": 4, "notes": "Good"})
    assert completed.status_code == 200
    data = completed.json()
    assert data["completed_task"]["status"] == "completed"
    assert data["completed_task"]["completed_at"]
    assert data["next_scheduled_task"]["status"] == "pending"
    assert data["next_scheduled_task"]["interval_days"] == 1
    assert data["next_scheduled_task"]["scheduled_for"] == (date.today() + timedelta(days=1)).isoformat()
    assert env.client.post(f"/api/v1/revision/{task_id}/complete", json={"recall_quality": 4}).status_code == 400

    # General task without topic, reschedule, skip and delete.
    general = env.client.post("/api/v1/revision", json={
        "title": "Read chapter notes", "scheduled_for": date.today().isoformat(),
    })
    assert general.status_code == 201, general.text
    general_id = general.json()["id"]
    assert general.json()["topic_id"] is None
    buckets = env.client.get("/api/v1/revision/upcoming").json()
    assert any(t["id"] == general_id for t in buckets["due_today"])
    moved = env.client.patch(f"/api/v1/revision/{general_id}/reschedule", json={
        "scheduled_for": (date.today() + timedelta(days=5)).isoformat(),
    })
    assert moved.status_code == 200
    assert moved.json()["rescheduled_count"] == 1
    skipped = env.client.patch(f"/api/v1/revision/{general_id}/reschedule", json={"status": "skipped"})
    assert skipped.json()["status"] == "skipped"
    assert env.client.delete(f"/api/v1/revision/{general_id}").status_code == 204
    assert env.client.delete(f"/api/v1/revision/{general_id}").status_code == 404
    assert env.client.post("/api/v1/revision", json={"scheduled_for": date.today().isoformat()}).status_code == 400


def test_knowledge_gaps_use_measured_mastery(env) -> None:
    ready = ready_document(env)
    subject_id = ready["subject"]["id"]
    doc_id = ready["document"]["id"]
    generated = env.client.post("/api/v1/quizzes/generate", json={
        "subject_id": subject_id, "document_id": doc_id, "difficulty": "medium", "quiz_type": "mcq", "question_count": 1,
    }).json()
    attempt = env.client.post(f"/api/v1/quizzes/{generated['quiz_set']['id']}/attempts").json()["attempt"]
    env.client.post(f"/api/v1/quizzes/attempts/{attempt['id']}/submit", json={
        "responses": [{"question_id": generated["questions"][0]["id"], "user_answer": "B"}],
    })
    gaps = env.client.post(f"/api/v1/documents/{doc_id}/intelligence/knowledge-gaps")
    assert gaps.status_code == 200, gaps.text
    assert gaps.json()["gaps"]
    assert "mastery" in gaps.json()["gaps"][0]["evidence"].lower()
