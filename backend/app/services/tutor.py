from __future__ import annotations

import re
from collections.abc import AsyncIterator
from typing import Any

from app.core.exceptions import AIProviderError, BadRequestError
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.prompts import TUTOR_SYSTEM, format_sources
from app.services.ai.schemas import TutorTurnOutput
from app.services.intelligence import clean_citations

REPLY_FIELD = re.compile(r'"reply"\s*:\s*"')


class TutorReplyStreamParser:
    """Decode the JSON reply string incrementally without exposing the JSON envelope."""

    def __init__(self) -> None:
        self.buffer = ""
        self.cursor: int | None = None
        self.value: list[str] = []
        self.complete = False

    def feed(self, text: str) -> str:
        self.buffer += text
        if self.complete:
            return ""
        if self.cursor is None:
            match = REPLY_FIELD.search(self.buffer)
            if not match:
                return ""
            self.cursor = match.end()

        delta: list[str] = []
        while self.cursor < len(self.buffer):
            char = self.buffer[self.cursor]
            if char == '"':
                self.cursor += 1
                self.complete = True
                break
            if char != "\\":
                delta.append(char)
                self.cursor += 1
                continue
            if self.cursor + 1 >= len(self.buffer):
                break
            escape = self.buffer[self.cursor + 1]
            simple = {'"': '"', "\\": "\\", "/": "/", "b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t"}
            if escape in simple:
                delta.append(simple[escape])
                self.cursor += 2
                continue
            if escape == "u":
                if self.cursor + 6 > len(self.buffer):
                    break
                try:
                    code_unit = int(self.buffer[self.cursor + 2:self.cursor + 6], 16)
                except ValueError:
                    self.cursor += 2
                    continue
                next_escape = self.cursor + 6
                tail = self.buffer[next_escape:]
                if (
                    0xD800 <= code_unit <= 0xDBFF
                    and (not tail or tail == "\\" or (tail.startswith("\\u") and len(tail) < 6))
                ):
                    break
                if 0xD800 <= code_unit <= 0xDBFF and tail.startswith("\\u"):
                    try:
                        low_surrogate = int(tail[2:6], 16)
                    except ValueError:
                        low_surrogate = -1
                    if 0xDC00 <= low_surrogate <= 0xDFFF:
                        delta.append(chr(0x10000 + ((code_unit - 0xD800) << 10) + low_surrogate - 0xDC00))
                        self.cursor = next_escape + 6
                        continue
                delta.append(chr(code_unit))
                self.cursor += 6
                continue
            self.cursor += 2
        decoded = "".join(delta)
        self.value.append(decoded)
        return decoded

MODE_INSTRUCTIONS = {
    "socratic": (
        "Mode: Socratic. Ask one guiding question at a time. Do not reveal the complete final answer on early "
        "turns. Progress from diagnose -> hint1 -> hint2 -> explain -> verify based on the student's replies."
    ),
    "concept_check": (
        "Mode: Concept check. Test the student's understanding of one concept with short, targeted checks. "
        "Confirm or correct their answer, then ask a follow-up check."
    ),
    "exam_prep": (
        "Mode: Exam preparation. Ask exam-style questions and give mark-scheme style feedback against the source. "
        "Explain the full model answer when the student attempts the question or asks to see it."
    ),
}


async def _retrieve_context(store: Any, ai: AIOrchestrator, user_id: str, session: dict[str, Any],
                            query: str) -> list[dict[str, Any]]:
    document_id = session.get("document_id")
    if not document_id:
        return []
    vector = await ai.embed_query(feature="tutor", text=query)
    return await store.retrieve_chunks(
        user_id, vector, document_id=document_id, topic_id=session.get("topic_id"),
        match_count=6, threshold=0.1,
    )


async def _history_text(store: Any, user_id: str, session_id: str, limit: int = 12) -> str:
    messages = await store.list_tutor_messages(user_id, session_id)
    lines = []
    for message in messages[-limit:]:
        speaker = "Student" if message["role"] == "student" else "Tutor"
        lines.append(f"{speaker}: {message['content']}")
    return "\n".join(lines) or "(no previous messages)"


async def create_session(store: Any, ai: AIOrchestrator, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
    subject = await store.get_subject(user_id, data["subject_id"])
    document = None
    topic = None
    if data.get("document_id"):
        document = await store.get_document(user_id, data["document_id"])
        if document["subject_id"] != subject["id"]:
            raise BadRequestError("The selected document is not part of this subject.")
    if data.get("topic_id"):
        topic = await store.get_topic(user_id, data["topic_id"])
        if topic["subject_id"] != subject["id"]:
            raise BadRequestError("The selected topic is not part of this subject.")
    title = data.get("title") or f"Tutor: {topic['name'] if topic else (document['title'] if document else subject['name'])}"
    session = await store.create_tutor_session(
        user_id,
        {
            "subject_id": subject["id"],
            "document_id": document["id"] if document else None,
            "topic_id": topic["id"] if topic else None,
            "title": title[:160],
            "mode": data.get("mode", "socratic"),
        },
    )
    initial = data.get("initial_question")
    if initial and initial.strip():
        return await send_message(store, ai, user_id, session["id"], initial.strip())
    messages = await store.list_tutor_messages(user_id, session["id"])
    return {"session": session, "messages": messages}


async def _generate_turn(store: Any, ai: AIOrchestrator, user_id: str, session: dict[str, Any],
                         student_text: str, *, force_hint_level: int | None = None,
                         strictness: str = "socratic") -> tuple[TutorTurnOutput, list[dict[str, Any]], str, str]:
    messages = await store.list_tutor_messages(user_id, session["id"])
    hint_levels = [int(m.get("hint_level") or 0) for m in messages if m.get("role") == "tutor"]
    current_hint = max(hint_levels) if hint_levels else 0
    chunks = await _retrieve_context(store, ai, user_id, session, student_text)
    sources = format_sources(chunks) if chunks else "(no source material selected or retrieved)"
    history = await _history_text(store, user_id, session["id"])
    mode = session.get("mode", "socratic")
    instruction = MODE_INSTRUCTIONS.get(mode, MODE_INSTRUCTIONS["socratic"])
    hint_rule = ""
    if force_hint_level:
        hint_rule = (
            f"The student asked for hint level {force_hint_level}. Give exactly that hint level: "
            "1 = conceptual nudge, 2 = structural clue with page reference, 3 = guided walkthrough that still leaves the final synthesis to the learner. "
            f"Set progression to hint{min(2, force_hint_level)} and do not reveal the complete final answer unless level 3 is a step-by-step walkthrough."
        )
    elif strictness == "concise":
        hint_rule = "The learner prefers concise replies. You may explain directly, then ask one verification question."
    elif strictness == "guided":
        hint_rule = "The learner prefers guided hints. After one diagnostic question, move faster to hint 1 and hint 2."
    else:
        hint_rule = (
            f"Current highest hint level given so far: {current_hint}. "
            "If the student's reasoning is correct, verify it; if they are stuck or asked for the answer, advance the hint ladder."
        )
    system = (
        f"{TUTOR_SYSTEM}\n{instruction}\n{hint_rule}\n"
        "Reply with JSON fields: assessment (correct/partial/misconception/off_track/unknown), "
        "detected_misconception, understanding_verified, reply, progression (diagnose/hint1/hint2/explain/verify), "
        "source_pages (real page numbers from the source only)."
    )
    user = (
        f"Conversation so far:\n{history}\n\n"
        f"Student's latest message:\n{student_text}\n\n"
        f"Source material:\n{sources}"
    )
    result = await ai.generate_structured(feature="tutor", schema=TutorTurnOutput, system=system, user=user)
    output: TutorTurnOutput = result.data
    citations = clean_citations(
        [{"page_number": page, "chunk_id": None} for page in output.source_pages], chunks, limit=4
    ) if chunks else []
    return output, citations, result.provider, result.model


async def stream_message(store: Any, ai: AIOrchestrator, user_id: str, session_id: str,
                         content: str) -> AsyncIterator[dict[str, Any]]:
    """Stream reply deltas and save the turn only after the provider JSON validates."""
    session = await store.get_tutor_session(user_id, session_id)
    if session["status"] != "active":
        raise BadRequestError("This tutor session is closed. Start a new session to continue.")
    prefs = await store.get_preferences(user_id) or {}
    strictness = prefs.get("tutor_hint_strictness") or "socratic"
    messages = await store.list_tutor_messages(user_id, session_id)
    hint_levels = [int(m.get("hint_level") or 0) for m in messages if m.get("role") == "tutor"]
    current_hint = max(hint_levels) if hint_levels else 0
    chunks = await _retrieve_context(store, ai, user_id, session, content)
    sources = format_sources(chunks) if chunks else "(no source material selected or retrieved)"
    history_lines = []
    for message in messages[-12:]:
        speaker = "Student" if message["role"] == "student" else "Tutor"
        history_lines.append(f"{speaker}: {message['content']}")
    history = "\n".join(history_lines) or "(no previous messages)"
    mode = session.get("mode", "socratic")
    instruction = MODE_INSTRUCTIONS.get(mode, MODE_INSTRUCTIONS["socratic"])
    hint_rule = (
        "The learner prefers concise replies. You may explain directly, then ask one verification question."
        if strictness == "concise" else
        "The learner prefers guided hints. After one diagnostic question, move faster to hint 1 and hint 2."
        if strictness == "guided" else
        f"Current highest hint level given so far: {current_hint}. If the student's reasoning is correct, verify it; "
        "if they are stuck or asked for the answer, advance the hint ladder."
    )
    system = (
        f"{TUTOR_SYSTEM}\n{instruction}\n{hint_rule}\n"
        "Reply with JSON fields: assessment (correct/partial/misconception/off_track/unknown), "
        "detected_misconception, understanding_verified, reply, progression (diagnose/hint1/hint2/explain/verify), "
        "source_pages (real page numbers from the source only). Put reply first in the JSON object."
    )
    user = (
        f"Conversation so far:\n{history}\n\nStudent's latest message:\n{content}\n\nSource material:\n{sources}"
    )
    parser = TutorReplyStreamParser()
    raw_parts: list[str] = []
    provider_name = "unknown"
    model_name = "unknown"
    yield {"event": "start", "data": {"session_id": session_id}}
    async for part in ai.generate_structured_stream(feature="tutor", schema=TutorTurnOutput, system=system, user=user):
        raw_parts.append(part)
        delta = parser.feed(part)
        if delta:
            yield {"event": "delta", "data": {"text": delta}}
    try:
        output = TutorTurnOutput.model_validate_json("".join(raw_parts))
    except (ValueError, TypeError) as exc:
        raise AIProviderError("The tutor returned an incomplete response. Try again.") from exc
    streamed_reply = "".join(parser.value)
    if parser.cursor is not None and streamed_reply != output.reply:
        raise AIProviderError("The tutor reply could not be safely decoded. Try again.")
    if not streamed_reply:
        yield {"event": "delta", "data": {"text": output.reply}}
    citations = clean_citations(
        [{"page_number": page, "chunk_id": None} for page in output.source_pages], chunks, limit=4
    ) if chunks else []
    result = getattr(ai, "last_stream_result", None)
    if result:
        provider_name = result.get("provider", provider_name)
        model_name = result.get("model", model_name)
    student_message = await store.add_tutor_message(
        user_id, session_id, {"role": "student", "content": content}
    )
    hint_level = {"hint1": 1, "hint2": 2, "explain": 2}.get(output.progression, 0)
    tutor_message = await store.add_tutor_message(
        user_id,
        session_id,
        {
            "role": "tutor", "content": output.reply,
            "is_hint": output.progression in ("hint1", "hint2"), "hint_level": hint_level,
            "detected_misconception": output.detected_misconception,
            "understanding_verified": output.understanding_verified,
            "source_citations": citations, "ai_provider": provider_name, "ai_model": model_name,
        },
    )
    understanding = "verified" if output.understanding_verified else (
        "developing" if output.assessment in ("correct", "partial") else "exploring"
    )
    updated = await store.update_tutor_session(user_id, session_id, {"understanding_level": understanding})
    yield {
        "event": "complete",
        "data": {"student_message": student_message, "tutor_message": tutor_message, "session": updated},
    }


async def send_message(store: Any, ai: AIOrchestrator, user_id: str, session_id: str,
                       content: str) -> dict[str, Any]:
    session = await store.get_tutor_session(user_id, session_id)
    if session["status"] != "active":
        raise BadRequestError("This tutor session is closed. Start a new session to continue.")
    prefs = await store.get_preferences(user_id) or {}
    strictness = prefs.get("tutor_hint_strictness") or "socratic"
    student_message = await store.add_tutor_message(
        user_id, session_id, {"role": "student", "content": content}
    )
    output, citations, provider, model = await _generate_turn(
        store, ai, user_id, session, content, strictness=strictness
    )
    hint_level = 0
    if output.progression == "hint1":
        hint_level = 1
    elif output.progression == "hint2" or output.progression == "explain":
        hint_level = 2
    tutor_message = await store.add_tutor_message(
        user_id,
        session_id,
        {
            "role": "tutor",
            "content": output.reply,
            "is_hint": output.progression in ("hint1", "hint2"),
            "hint_level": hint_level,
            "detected_misconception": output.detected_misconception,
            "understanding_verified": output.understanding_verified,
            "source_citations": citations,
            "ai_provider": provider,
            "ai_model": model,
        },
    )
    if output.understanding_verified:
        understanding = "verified"
    elif output.assessment in ("correct", "partial"):
        understanding = "developing"
    else:
        understanding = "exploring"
    updated = await store.update_tutor_session(user_id, session_id, {"understanding_level": understanding})
    return {
        "student_message": student_message,
        "tutor_message": tutor_message,
        "session": updated,
    }


async def request_hint(store: Any, ai: AIOrchestrator, user_id: str, session_id: str,
                       target_hint_level: int | None = None) -> dict[str, Any]:
    session = await store.get_tutor_session(user_id, session_id)
    if session["status"] != "active":
        raise BadRequestError("This tutor session is closed.")
    messages = await store.list_tutor_messages(user_id, session_id)
    student_messages = [m for m in messages if m["role"] == "student"]
    if not student_messages:
        raise BadRequestError("Send a question or your reasoning before asking for a hint.")
    current = max([int(m.get("hint_level") or 0) for m in messages if m["role"] == "tutor"] or [0])
    level = target_hint_level or min(3, current + 1)
    last_student = student_messages[-1]["content"]
    output, citations, provider, model = await _generate_turn(
        store, ai, user_id, session, last_student, force_hint_level=level
    )
    hint_message = await store.add_tutor_message(
        user_id,
        session_id,
        {
            "role": "tutor",
            "content": output.reply,
            "is_hint": True,
            "hint_level": level,
            "detected_misconception": output.detected_misconception,
            "understanding_verified": output.understanding_verified,
            "source_citations": citations,
            "ai_provider": provider,
            "ai_model": model,
        },
    )
    return {"hint_message": hint_message}
