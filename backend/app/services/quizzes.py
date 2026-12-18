from __future__ import annotations

from datetime import UTC, date, timedelta
from typing import Any

from app.core.exceptions import (
    AIProviderError,
    AttemptAlreadySubmittedError,
    BadRequestError,
    NotFoundError,
)
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.prompts import BASE_SYSTEM, QUIZ_EVAL_SYSTEM, format_sources
from app.services.ai.schemas import (
    QuizGenerationOutput,
    ShortAnswerEvaluation,
)
from app.services.algorithms import adaptive_difficulty, update_mastery
from app.services.intelligence import clean_citations

TYPE_INSTRUCTIONS = {
    "mcq": "Every question must be multiple choice with 2 to 4 options and one correct option id.",
    "short_answer": "Every question must be short_answer with concise reference answer and rubric; options must be empty.",
    "mixed": "Use a mix of mcq and short_answer questions.",
}


async def generate_quiz(store: Any, ai: AIOrchestrator, user_id: str, payload: dict[str, Any],
                        *, title_prefix: str = "") -> dict[str, Any]:
    subject = await store.get_subject(user_id, payload["subject_id"])
    document = None
    topic = None
    if payload.get("document_id"):
        document = await store.get_document(user_id, payload["document_id"])
        if document["subject_id"] != subject["id"]:
            raise BadRequestError("The selected document is not part of this subject.")
        if document["processing_status"] != "completed":
            raise BadRequestError("The selected document is still processing. Wait until it is completed.")
    if payload.get("topic_id"):
        topic = await store.get_topic(user_id, payload["topic_id"])
        if topic["subject_id"] != subject["id"]:
            raise BadRequestError("The selected topic is not part of this subject.")

    chunks = await store.get_chunks_for_generation(
        user_id, subject["id"], document_id=document["id"] if document else None,
        topic_id=topic["id"] if topic else None, limit=24,
    )
    if not chunks and (document or topic):
        raise BadRequestError("The selected material has no processed text chunks yet.")
    if not chunks:
        raise BadRequestError(
            "No processed study material is available for this subject yet. Upload a document and wait for processing."
        )

    requested_difficulty = payload.get("difficulty", "adaptive")
    resolved_difficulty = requested_difficulty
    if requested_difficulty == "adaptive":
        mastery = await store.mastery_details(user_id, subject_id=subject["id"])
        avg = (sum(float(m["mastery_score"]) for m in mastery) / len(mastery)) if mastery else None
        resolved_difficulty = adaptive_difficulty(avg)

    topics = await store.list_topics(user_id, subject_id=subject["id"])
    topic_names = {t["name"].lower(): t for t in topics}
    quiz_type = payload.get("quiz_type", "mixed")
    count = int(payload.get("question_count", 5))
    sources_text = format_sources(
        [{"chunk_id": c["id"], "page_number": c["page_number"], "content": c["content"]} for c in chunks]
    )
    topic_list = "\n".join(f"- {t['name']}" for t in topics) or "(no topics extracted yet)"
    prompt = (
        f"Generate exactly {count} {resolved_difficulty}-difficulty {quiz_type} questions from "
        f"'{subject['name']}'"
        f"{f' (document: {document['title']})' if document else ''}"
        f"{f' (topic: {topic['name']})' if topic else ''}.\n"
        f"{TYPE_INSTRUCTIONS[quiz_type]}\n"
        "Each question needs: question_type, prompt, options (mcq only: ids like A, B, C, D), "
        "correct_answer (mcq: the option id; short_answer: the model answer), explanation, difficulty, "
        "topic_name (choose from the topic list when it fits), source_page_numbers (real pages from the sources).\n"
        "Do not copy the answer into the question prompt. Never invent facts or pages.\n"
        f"Known topics:\n{topic_list}\n\nSource chunks:\n{sources_text}"
    )
    result = await ai.generate_structured(
        feature="quiz_gen", schema=QuizGenerationOutput, system=BASE_SYSTEM, user=prompt, temperature=0.3,
    )
    generated = result.data.questions
    prepared: list[dict[str, Any]] = []
    valid_pages = {int(c["page_number"]) for c in chunks}
    all_topic_ids = {t["id"] for t in topics}
    selected_topic_id = topic["id"] if topic else None
    for item in generated:
        if quiz_type != "mixed" and item.question_type != quiz_type:
            continue
        q_topic_id = selected_topic_id
        if not q_topic_id and item.topic_name:
            match = topic_names.get(item.topic_name.strip().lower())
            q_topic_id = match["id"] if match else None
        if not q_topic_id and document:
            q_topic_id = next((t["id"] for t in topics if t["document_id"] == document["id"]), None)
        if not q_topic_id and topics:
            q_topic_id = topics[0]["id"]
        if q_topic_id and q_topic_id not in all_topic_ids:
            q_topic_id = None
        pages = sorted({p for p in item.source_page_numbers if p in valid_pages})[:6]
        if not pages:
            pages = [int(chunks[0]["page_number"])]
        chunk_ids = [c["id"] for c in chunks if int(c["page_number"]) in pages][:4]
        if item.question_type == "mcq":
            options = [opt for opt in item.options if opt.text.strip()][:6]
            # Assign safe option ids and make them unique.
            normalized_options = []
            used: set[str] = set()
            for index, option in enumerate(options):
                oid = option.id.strip()[:4] or chr(65 + index)
                while oid in used:
                    oid = chr(65 + len(used))
                    if oid in used:
                        oid = f"O{len(used)}"
                used.add(oid)
                normalized_options.append({"id": oid, "text": option.text.strip()})
            if len(normalized_options) < 2:
                continue
            correct_raw = item.correct_answer.strip()
            correct_id = None
            for option in normalized_options:
                if correct_raw.lower() in (option["id"].lower(), option["text"].lower()):
                    correct_id = option["id"]
                    break
            if not correct_id:
                # Try matching an option letter inside the answer text.
                for option in normalized_options:
                    if correct_raw.lower().startswith(option["id"].lower()):
                        correct_id = option["id"]
                        break
            if not correct_id:
                continue
            prepared.append({
                "question_type": "mcq",
                "prompt": item.prompt.strip(),
                "options": normalized_options,
                "correct_answer": correct_id,
                "grading_rubric": None,
                "explanation": item.explanation.strip(),
                "difficulty": item.difficulty,
                "topic_id": q_topic_id,
                "source_chunk_ids": chunk_ids,
                "source_page_numbers": pages,
            })
        else:
            prepared.append({
                "question_type": "short_answer",
                "prompt": item.prompt.strip(),
                "options": None,
                "correct_answer": item.correct_answer.strip(),
                "grading_rubric": item.explanation.strip(),
                "explanation": item.explanation.strip(),
                "difficulty": item.difficulty,
                "topic_id": q_topic_id,
                "source_chunk_ids": chunk_ids,
                "source_page_numbers": pages,
            })
        if len(prepared) >= count:
            break
    if not prepared:
        raise AIProviderError("The AI provider did not return valid quiz questions for this setup.")

    title = payload.get("title") or (
        f"{title_prefix}{subject['name']} {resolved_difficulty.title()} quiz"
    )
    quiz_set = await store.create_quiz(
        user_id,
        {
            "subject_id": subject["id"],
            "document_id": document["id"] if document else None,
            "topic_id": topic["id"] if topic else None,
            "title": title[:160],
            "difficulty": requested_difficulty,
            "quiz_type": quiz_type,
            "question_count": len(prepared),
            "source_chunk_ids": [c["id"] for c in chunks[:12]],
            "ai_provider": result.provider,
            "ai_model": result.model,
        },
        prepared,
    )
    questions_public = [
        {
            "id": q["id"],
            "quiz_set_id": q["quiz_set_id"],
            "question_index": q["question_index"],
            "question_type": q["question_type"],
            "difficulty": q["difficulty"],
            "prompt": q["prompt"],
            "options": q.get("options"),
            "source_page_numbers": q.get("source_page_numbers") or [],
            "topic_id": q.get("topic_id"),
        }
        for q in quiz_set["questions"]
    ]
    return {
        "quiz_set": {**quiz_set["quiz_set"], "subject_name": subject["name"],
                     "document_title": document["title"] if document else None},
        "questions": questions_public,
        "resolved_difficulty": resolved_difficulty,
        "ai_provider": result.provider,
        "ai_model": result.model,
    }


async def get_quiz_public(store: Any, user_id: str, quiz_set_id: str) -> dict[str, Any]:
    return await store.get_quiz(user_id, quiz_set_id)


async def start_attempt(store: Any, user_id: str, quiz_set_id: str) -> dict[str, Any]:
    quiz = await store.get_quiz(user_id, quiz_set_id)
    total = len(quiz["questions"])
    if total == 0:
        raise BadRequestError("This quiz has no questions.")
    attempt = await store.create_attempt(user_id, quiz_set_id, total)
    return {"attempt": attempt, "questions": quiz["questions"], "quiz_set": quiz["quiz_set"]}


async def _evaluate_short_answer(ai: AIOrchestrator, question: dict[str, Any], answer: dict[str, Any],
                                 student_answer: str) -> tuple[ShortAnswerEvaluation, str, str]:
    sources = ""
    if question.get("source_page_numbers"):
        sources = f"Source pages referenced: {question['source_page_numbers']}"
    prompt = (
        f"Question: {question['prompt']}\n"
        f"Reference answer: {answer['correct_answer']}\n"
        f"Grading rubric: {answer.get('grading_rubric') or '(use the reference answer)'}\n"
        f"Explanation: {answer.get('explanation') or ''}\n"
        f"{sources}\n"
        f"<student_answer>\n{student_answer}\n</student_answer>\n"
        "Return score_awarded (0, 0.5 or 1), is_correct, feedback, misconception_detected."
    )
    result = await ai.generate_structured(
        feature="quiz_eval", schema=ShortAnswerEvaluation, system=QUIZ_EVAL_SYSTEM, user=prompt, temperature=0.0,
    )
    return result.data, result.provider, result.model


async def submit_attempt(store: Any, ai: AIOrchestrator, user_id: str, attempt_id: str,
                         payload: dict[str, Any]) -> dict[str, Any]:
    attempt = await store.get_attempt(user_id, attempt_id, for_update=True)
    if attempt["status"] != "in_progress":
        raise AttemptAlreadySubmittedError("This quiz attempt was already submitted.")
    quiz = await store.get_quiz_with_answers(user_id, attempt["quiz_set_id"])
    questions = quiz["questions"]
    answers_by_question = {a["question_id"]: a for a in quiz["answers"]}
    if not questions:
        raise BadRequestError("This quiz has no questions.")
    response_inputs = {r["question_id"]: r for r in payload["responses"]}
    valid_ids = {q["id"] for q in questions}
    unknown = set(response_inputs) - valid_ids
    if unknown:
        raise BadRequestError("The submission contains a question that is not part of this quiz.")

    evaluated: list[dict[str, Any]] = []
    eval_rows: list[dict[str, Any]] = []
    eval_provider: str | None = None
    eval_model: str | None = None
    for question in questions:
        answer = answers_by_question.get(question["id"])
        if not answer:
            raise NotFoundError("The answer key for this quiz is incomplete.")
        response_input = response_inputs.get(question["id"])
        student_answer = (response_input["user_answer"] if response_input else "").strip()
        is_correct = False
        score = 0.0
        feedback: str | None = None
        misconception: str | None = None
        if not student_answer:
            feedback = "No answer was submitted."
        elif question["question_type"] == "mcq":
            correct = str(answer["correct_answer"]).strip()
            normalized = student_answer.lower()
            options = question.get("options") or []
            matched_text = any(
                str(opt.get("id", "")).lower() == normalized or str(opt.get("text", "")).strip().lower() == normalized
                for opt in options
            )
            is_correct = normalized == correct.lower()
            if not is_correct and matched_text:
                for opt in options:
                    if str(opt.get("text", "")).strip().lower() == normalized and str(opt.get("id", "")).lower() == correct.lower():
                        is_correct = True
                        break
                if not is_correct:
                    for opt in options:
                        if str(opt.get("id", "")).lower() == normalized and str(opt.get("text", "")).strip().lower() == correct.lower():
                            is_correct = True
                            break
            score = 1.0 if is_correct else 0.0
            feedback = "Correct." if is_correct else "Incorrect. Review the explanation."
        else:
            evaluation, eval_provider, eval_model = await _evaluate_short_answer(ai, question, answer, student_answer)
            score = float(evaluation.score_awarded)
            is_correct = bool(evaluation.is_correct)
            feedback = evaluation.feedback
            misconception = evaluation.misconception_detected
        eval_rows.append({
            "question_id": question["id"],
            "topic_id": question.get("topic_id"),
            "user_answer": student_answer,
            "is_correct": is_correct,
            "score_awarded": score,
            "ai_feedback": feedback,
            "misconception_detected": misconception,
            "response_time_seconds": response_input.get("response_time_seconds") if response_input else None,
        })
        evaluated.append({
            "question_id": question["id"],
            "question_index": question["question_index"],
            "question_type": question["question_type"],
            "prompt": question["prompt"],
            "options": question.get("options"),
            "topic_id": question.get("topic_id"),
            "source_page_numbers": question.get("source_page_numbers") or [],
            "user_answer": student_answer,
            "is_correct": is_correct,
            "score_awarded": score,
            "correct_answer": answer["correct_answer"],
            "explanation": answer["explanation"],
            "ai_feedback": feedback,
            "misconception_detected": misconception,
        })

    total = len(questions)
    correct_count = sum(row["score_awarded"] for row in eval_rows)
    score_percentage = round((correct_count / total) * 100, 2)
    duration = payload.get("duration_seconds")
    if duration is None and attempt.get("started_at"):
            from datetime import datetime
            started = attempt["started_at"]
            if isinstance(started, str):
                try:
                    started = datetime.fromisoformat(started)
                except ValueError:
                    started = None
            if isinstance(started, datetime):
                if started.tzinfo is None:
                    started = started.replace(tzinfo=UTC)
                duration = max(0, int((datetime.now(UTC) - started).total_seconds()))
    await store.insert_quiz_responses(user_id, attempt, eval_rows)
    updated_attempt = await store.update_attempt_result(
        user_id, attempt_id, correct_count=round(correct_count, 2),
        score_percentage=score_percentage, duration_seconds=duration,
    )

    quiz_set = quiz["quiz_set"]
    topics = await store.list_topics(user_id, subject_id=quiz_set["subject_id"])
    topic_names = {t["id"]: t["name"] for t in topics}
    by_topic: dict[str, list[dict[str, Any]]] = {}
    for row in eval_rows:
        if row.get("topic_id"):
            by_topic.setdefault(row["topic_id"], []).append(row)
    updated_mastery: list[dict[str, Any]] = []
    scheduled_revisions: list[dict[str, Any]] = []
    for topic_id, rows in by_topic.items():
        count = len(rows)
        correct_n = sum(1 for r in rows if r["is_correct"])
        incorrect_n = sum(1 for r in rows if not r["is_correct"])
        topic_accuracy = sum(r["score_awarded"] for r in rows) / count if count else 0.0
        existing = await store.get_topic_mastery(user_id, topic_id)
        tags = [r["misconception_detected"] for r in rows if r.get("misconception_detected")]
        values = update_mastery(
            existing, topic_accuracy=topic_accuracy, difficulty="medium",
            correct_count=correct_n, incorrect_count=max(0, incorrect_n), tags=tags,
        )
        # A partial short answer counts as neither fully correct nor incorrect.
        values["attempts_count"] = int((existing or {}).get("attempts_count") or 0) + count
        mastery_row = await store.upsert_topic_mastery(
            user_id, quiz_set["subject_id"], topic_id, values
        )
        mastery_row["topic_name"] = topic_names.get(topic_id, "Topic")
        updated_mastery.append(mastery_row)
        if topic_accuracy < 0.75:
            task = await store.create_revision_task(
                user_id,
                {
                    "subject_id": quiz_set["subject_id"],
                    "topic_id": topic_id,
                    "source_quiz_attempt_id": attempt_id,
                    "title": f"Review {topic_names.get(topic_id, 'topic')}",
                    "priority": 1,
                    "scheduled_for": (date.today() + timedelta(days=1)).isoformat(),
                },
            )
            scheduled_revisions.append(task)

    return {
        "attempt": updated_attempt,
        "responses_evaluated": evaluated,
        "updated_topic_mastery": updated_mastery,
        "scheduled_revisions": scheduled_revisions,
        "ai_provider": eval_provider,
        "ai_model": eval_model,
    }


async def get_attempt_detail(store: Any, user_id: str, attempt_id: str) -> dict[str, Any]:
    attempt = await store.get_attempt(user_id, attempt_id)
    if attempt["status"] != "evaluated":
        raise BadRequestError("This attempt has not been evaluated yet.")
    quiz = await store.get_quiz(user_id, attempt["quiz_set_id"])
    breakdown = await store.get_attempt_breakdown(user_id, attempt_id)
    return {"attempt": attempt, "quiz_set": quiz["quiz_set"], "breakdown": breakdown}


__all__ = [
    "clean_citations",
    "generate_quiz",
    "get_attempt_detail",
    "get_quiz_public",
    "start_attempt",
    "submit_attempt",
]
