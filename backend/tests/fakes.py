"""Test-only doubles. The AI provider and store here are deterministic fakes used ONLY by tests.

They are clearly labelled as fakes: no production code path constructs them. Real providers and
Postgres are used when configured; the test suite avoids claiming those live systems were tested.
"""
from __future__ import annotations

import hashlib
import math
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

from app.core.exceptions import (
    AttemptAlreadySubmittedError,
    DuplicateDocumentError,
    NotFoundError,
)
from app.services.ai.interfaces import AIResult, ProviderError, ProviderUsage

DIM = 1536
NOW = lambda: datetime.now(UTC).isoformat()


def _today() -> date:
    return datetime.now(UTC).date()


def _tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", (text or "").lower())


STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "to", "of", "in", "on", "at",
    "for", "from", "by", "with", "and", "or", "but", "as", "it", "this", "that", "these", "those",
    "do", "does", "did", "how", "what", "why", "when", "where", "who", "which", "can", "could",
    "should", "would", "will", "about", "into", "your", "you", "we", "they", "he", "she", "its",
    "their", "our", "has", "have", "had", "not", "no", "if", "then", "than", "so", "such", "also",
    "there", "here", "more", "most", "some", "any", "all", "says", "say", "document",
}


def _content_tokens(text: str) -> list[str]:
    return [t for t in _tokens(text) if t not in STOPWORDS and len(t) > 2]


def embed(text: str) -> list[float]:
    """Deterministic hashed bag-of-words embedding (test fake only)."""
    vector = [0.0] * DIM
    for token in _content_tokens(text):
        idx = int(hashlib.sha256(token.encode()).hexdigest(), 16) % DIM
        vector[idx] += 1.0
    norm = math.sqrt(sum(v * v for v in vector))
    if norm == 0:
        vector[0] = 1.0
        norm = 1.0
    return [v / norm for v in vector]


def cosine(a: list[float], b: list[float]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def _sources_from_prompt(user: str) -> list[dict[str, Any]]:
    sources = []
    pattern = re.compile(r'<source_chunk id="([^"]*)" page="([^"]*)">\n(.*?)\n</source_chunk>', re.DOTALL)
    for chunk_id, page, content in pattern.findall(user):
        try:
            page_num = int(page)
        except ValueError:
            page_num = 1
        sources.append({"chunk_id": chunk_id, "page_number": page_num, "content": content.strip()})
    return sources


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if len(s.strip()) > 15]


class FakeProvider:
    """Scripted provider for deterministic tests. Not a real AI provider."""

    provider_name = "fake"

    def __init__(self, *, fail_retryable: bool = False, wrong_dimensions: bool = False,
                 ocr_text: str | None = None) -> None:
        self.fail_retryable = fail_retryable
        self.wrong_dimensions = wrong_dimensions
        self.ocr_text = ocr_text
        self.calls: list[str] = []

    async def generate_text(self, *, system: str, messages: list[dict[str, str]], temperature: float = 0.3,
                            max_tokens: int | None = None) -> AIResult:
        self.calls.append("text")
        if self.fail_retryable:
            raise ProviderError("simulated outage", retryable=True)
        return AIResult(data="OK", provider="fake", model="fake-chat", input_tokens=3, output_tokens=1, latency_ms=1)

    async def generate_structured(self, *, system: str, user: str, schema, temperature: float = 0.2,
                                  max_tokens: int | None = None) -> AIResult:
        name = schema.__name__
        self.calls.append(name)
        if self.fail_retryable:
            raise ProviderError("simulated outage", retryable=True)
        data = self._build(name, user, schema, system)
        parsed = schema.model_validate(data)
        return AIResult(data=parsed, provider="fake", model="fake-structured", input_tokens=100,
                        output_tokens=80, latency_ms=2)

    async def stream_structured(self, *, system: str, user: str, schema, temperature: float = 0.2,
                                max_tokens: int | None = None):
        result = await self.generate_structured(system=system, user=user, schema=schema,
                                                temperature=temperature, max_tokens=max_tokens)
        encoded = result.data.model_dump_json()
        self.calls.append("stream")
        for index in range(0, len(encoded), 17):
            yield encoded[index:index + 17]

    def _build(self, name: str, user: str, schema, system: str = "") -> dict[str, Any]:
        sources = _sources_from_prompt(user)
        first = sources[0] if sources else {"chunk_id": "", "page_number": 1, "content": user[:400]}
        content = first["content"]
        sentences = _sentences(content) or [content[:120] or "Study material sentence."]
        page_one = first["page_number"]
        last_page = max((s["page_number"] for s in sources), default=page_one)
        chunk_cites = [
            {"page_number": s["page_number"], "chunk_id": s["chunk_id"] or None, "excerpt": _sentences(s["content"])[0][:120] if _sentences(s["content"]) else s["content"][:100]}
            for s in sources[:4]
        ]
        if name == "OutlineOutput":
            title_match = re.search(r"Document title: (.+)", user)
            title = (title_match.group(1).strip() if title_match else "Document")[:100]
            pages = [int(p) for p in re.findall(r'<page number="(\d+)">', user)] or [1]
            chapter_rows = []
            for idx, page in enumerate(sorted(set(pages))):
                chapter_rows.append({
                    "title": f"Chapter {idx + 1}: {title}",
                    "start_page": page,
                    "end_page": page,
                    "summary": f"Key ideas from page {page}.",
                    "topics": [{
                        "name": "Core concepts", "description": "Main ideas",
                        "start_page": page, "end_page": page,
                    }],
                })
            return {"chapters": chapter_rows}
        if name == "SummaryOutput":
            return {
                "summary_markdown": f"## Summary of the document\n\n{sentences[0]} " + (" ".join(sentences[1:3]) or "The document explains its core concepts."),
                "key_takeaways": [sentences[0][:200], (sentences[1] if len(sentences) > 1 else sentences[0])[:200]],
                "citations": chunk_cites,
            }
        if name == "ChapterSummariesOutput":
            return {"chapters": [{
                "title": "Chapter 1", "summary_markdown": f"### Chapter 1\n\n{sentences[0]}",
                "key_points": [sentences[0][:200]], "page_start": page_one, "page_end": last_page,
            }]}
        words = list(dict.fromkeys(w for w in _tokens(content) if len(w) > 4))[:6] or ["concept"]
        if name == "KeywordsOutput":
            return {
                "keywords": [{"term": w.title(), "importance": "high", "explanation": f"Important term in: {sentences[0][:120]}", "pages": [page_one]} for w in words[:4]],
                "concepts": [{"name": w.title(), "description": sentences[0][:150], "pages": [page_one]} for w in words[:3]],
            }
        if name == "GlossaryOutput":
            return {"terms": [{"term": w.title(), "simple_definition": f"A key idea from the source: {w}.",
                               "detailed_explanation": sentences[0][:300], "pages": [page_one]} for w in words[:4]]}
        if name == "FormulasOutput":
            formulas = []
            for line in content.splitlines():
                if "=" in line and len(line.strip()) > 3:
                    formulas.append({"name": "Formula from source", "expression": line.strip()[:200],
                                     "meaning": "Equation stated in the document.", "variables": [],
                                     "pages": [page_one]})
                    break
            return {"formulas": formulas}
        if name == "TablesOutput":
            tables = []
            if "|" in content:
                rows = [line for line in content.splitlines() if "|" in line][:6]
                tables.append({"title": "Table from source", "headers": [c.strip() for c in rows[0].split("|")][:6],
                               "rows": [[c.strip() for c in r.split("|")][:6] for r in rows[1:]], "pages": [page_one]})
            return {"tables": tables}
        if name == "ConceptMapOutput":
            nodes = [{"id": f"n{i}", "label": w.title(), "description": "Concept from the source", "pages": [page_one]} for i, w in enumerate(words[:4])]
            while len(nodes) < 2:
                nodes.append({"id": f"n{len(nodes)}", "label": "Concept", "description": "", "pages": [page_one]})
            edges = [{"source": nodes[i]["id"], "target": nodes[i + 1]["id"], "relation": "relates to"} for i in range(len(nodes) - 1)]
            return {"nodes": nodes, "edges": edges}
        if name == "StudyGuideOutput":
            return {
                "title": "Study guide from source",
                "sections": [{"heading": "Key ideas", "content_markdown": f"{sentences[0]}\n\n" + " ".join(sentences[1:3]),
                              "key_points": [sentences[0][:200]], "pages": [page_one, last_page]}],
                "review_questions": ["Explain the main idea in your own words."],
            }
        if name == "FlashcardsOutput":
            count_match = re.search(r"Create (\d+) ", user)
            count = int(count_match.group(1)) if count_match else 4
            cards = []
            pool = [s for s in sentences] or [content[:100] or "Key fact from the document."]
            for i in range(count):
                sentence = pool[i % len(pool)]
                cards.append({"front": f"What does the source say about this point ({i + 1})?", "back": sentence[:400], "page_number": page_one})
            return {"cards": cards}
        if name == "AskOutput":
            question_match = re.search(r"Question: (.+)", user)
            question = question_match.group(1).strip() if question_match else ""
            q_tokens = set(_content_tokens(question))
            best = None
            for source in sources:
                for sentence in _sentences(source["content"]):
                    overlap = len(q_tokens & set(_content_tokens(sentence)))
                    if overlap > 0 and (best is None or overlap > best[0]):
                        best = (overlap, source, sentence)
            if not best:
                return {"answer_markdown": "The document does not contain enough information to answer this question.",
                        "sufficient_information": False, "citations": []}
            _, source, sentence = best
            return {
                "answer_markdown": f"According to the document (page {source['page_number']}): {sentence}",
                "sufficient_information": True,
                "citations": [{"page_number": source["page_number"], "chunk_id": source["chunk_id"] or None, "quote": sentence[:200]}],
            }
        if name == "ExplainPassageOutput":
            return {
                "explanation_markdown": f"In simpler words: {sentences[0]} The related idea from the source is: {(sentences[1] if len(sentences) > 1 else sentences[0])[:250]}",
                "key_points": [sentences[0][:160]],
                "citations": chunk_cites[:2],
            }
        if name == "CompareOutput":
            a_match = re.search(r"document A \('([^']*)'\)", user)
            b_match = re.search(r"document B \('([^']*)'\)", user)
            a_title = a_match.group(1) if a_match else "Document A"
            b_title = b_match.group(1) if b_match else "Document B"
            return {
                "summary": f"Document A ({a_title}) and Document B ({b_title}) cover related study material with different emphasis.",
                "similarities": ["Both documents present structured study material."],
                "differences": [{"aspect": "Focus", "doc_a": f"Focus of {a_title}", "doc_b": f"Focus of {b_title}"}],
            }
        if name == "KnowledgeGapsOutput":
            lines = [ln.strip("- ").strip() for ln in user.splitlines() if ln.strip().startswith("- ") and "mastery" in ln]
            gaps = []
            for line in lines:
                if "mastery" in line:
                    gaps.append({"topic": line.split(":")[0], "description": "Measured mastery is below the target level.",
                                 "evidence": line, "pages": [page_one]})
            if not gaps:
                gaps = [{"topic": "Self-check coverage", "description": "No quiz attempts exist yet, so performance gaps are not measured. Review the chapter summaries and attempt a quiz.",
                         "evidence": "No measured quiz attempts for this document yet.", "pages": [page_one]}]
            return {"gaps": gaps, "coverage_summary": "Coverage is based only on the supplied source and measured mastery data."}
        if name == "QuizGenerationOutput":
            count_match = re.search(r"Generate exactly (\d+)", user)
            count = int(count_match.group(1)) if count_match else 5
            qtype = "mixed"
            if "Every question must be multiple choice" in user:
                qtype = "mcq"
            elif "Every question must be short_answer" in user:
                qtype = "short_answer"
            diff_match = re.search(r"Generate exactly \d+ (\w+)-difficulty", user)
            difficulty = diff_match.group(1) if diff_match and diff_match.group(1) in ("easy", "medium", "hard") else "medium"
            topics_match = re.search(r"Known topics:\n(.*?)\n\nSource chunks:", user, re.DOTALL)
            topic_names = [ln.strip("- ").strip() for ln in (topics_match.group(1) if topics_match else "").splitlines() if ln.strip().startswith("-")]
            topic_name = topic_names[0] if topic_names else None
            sentences = []
            for source in sources:
                for sentence in _sentences(source["content"]):
                    sentences.append((sentence, source["page_number"]))
            if not sentences:
                sentences = [("The document explains its central idea.", page_one)]
            questions = []
            for i in range(count):
                sentence, page = sentences[i % len(sentences)]
                kind = "mcq" if qtype == "mixed" and i % 2 == 0 else ("short_answer" if qtype == "mixed" else qtype)
                if kind == "mcq":
                    questions.append({
                        "question_type": "mcq",
                        "prompt": f"Which statement matches page {page} of the material?",
                        "options": [
                            {"id": "A", "text": sentence[:240]},
                            {"id": "B", "text": "An unrelated statement not in the source."},
                            {"id": "C", "text": "The opposite of the source statement."},
                            {"id": "D", "text": "A statement about a different topic."},
                        ],
                        "correct_answer": "A",
                        "explanation": f"Page {page} states: {sentence[:200]}",
                        "difficulty": difficulty,
                        "topic_name": topic_name,
                        "source_page_numbers": [page],
                    })
                else:
                    questions.append({
                        "question_type": "short_answer",
                        "prompt": f"In your own words, explain: {sentence[:150]}" if i % 2 else f"State the key point from page {page}.",
                        "options": [],
                        "correct_answer": sentence[:300],
                        "explanation": f"The source on page {page} says: {sentence[:200]}",
                        "difficulty": difficulty,
                        "topic_name": topic_name,
                        "source_page_numbers": [page],
                    })
            return {"questions": questions}
        if name == "ShortAnswerEvaluation":
            ref_match = re.search(r"Reference answer: (.+)", user)
            student_match = re.search(r"<student_answer>\n(.*?)\n</student_answer>", user, re.DOTALL)
            reference = set(_tokens(ref_match.group(1) if ref_match else ""))
            student = set(_tokens(student_match.group(1) if student_match else ""))
            if not student:
                return {"score_awarded": 0.0, "is_correct": False, "feedback": "No answer was submitted.", "misconception_detected": None}
            overlap = len(reference & student) / max(1, len(reference))
            if overlap >= 0.6:
                return {"score_awarded": 1.0, "is_correct": True, "feedback": "Correct: your answer matches the key idea.", "misconception_detected": None}
            if overlap >= 0.25:
                return {"score_awarded": 0.5, "is_correct": False, "feedback": "Partly correct: include the main idea from the reference.", "misconception_detected": "incomplete_answer"}
            return {"score_awarded": 0.0, "is_correct": False, "feedback": "Not correct: review the explanation.", "misconception_detected": "missing_key_idea"}
        if name == "TutorTurnOutput":
            forced = re.search(r"hint level (\d)", system + "\n" + user)
            student_msg_match = re.search(r"Student's latest message:\n(.*?)\n\nSource material:", user, re.DOTALL)
            student_msg = (student_msg_match.group(1) if student_msg_match else "").lower()
            history = user.split("Student's latest message:")[0]
            student_turns = len(re.findall(r"Student:", history))
            pages = [s["page_number"] for s in sources[:2]] or []
            if forced:
                level = int(forced.group(1))
                return {"assessment": "unknown", "detected_misconception": None, "understanding_verified": False,
                        "reply": f"Hint {level}: connect your reasoning to the definition in the source." + (f" See page {pages[0]}." if pages else ""),
                        "progression": "hint1" if level == 1 else "hint2", "source_pages": pages}
            if student_turns <= 1 and "pages" not in student_msg and "frames" not in student_msg:
                return {"assessment": "off_track", "detected_misconception": None, "understanding_verified": False,
                        "reply": "Good start. What do you already know about how memory is divided into fixed-size blocks? Explain your reasoning.",
                        "progression": "diagnose", "source_pages": pages}
            if "pages" in student_msg or "frames" in student_msg or student_turns >= 3:
                return {"assessment": "correct", "detected_misconception": None, "understanding_verified": True,
                        "reply": "Correct. Paging divides memory into fixed-size pages mapped into frames. " + (f"This is stated on page {pages[0]}." if pages else ""),
                        "progression": "explain", "source_pages": pages}
            return {"assessment": "partial", "detected_misconception": "incomplete_answer", "understanding_verified": False,
                    "reply": "You are close. Hint 1: think about fixed-size blocks of memory. What are they called?",
                    "progression": "hint1", "source_pages": pages}
        # Fallback for unexpected schema
        raise ProviderError(f"FakeProvider has no script for {name}", retryable=False)

    async def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], ProviderUsage]:
        self.calls.append("embed")
        if self.fail_retryable:
            raise ProviderError("simulated embedding outage", retryable=True)
        vectors = [embed(text) for text in texts]
        if self.wrong_dimensions:
            vectors = [[0.0] * 3 for _ in texts]
        return vectors, ProviderUsage(input_tokens=sum(max(1, len(t) // 4) for t in texts))

    async def embed_query(self, text: str) -> tuple[list[float], ProviderUsage]:
        vectors, usage = await self.embed_texts([text])
        return vectors[0], usage

    async def vision_ocr(self, image_png: bytes, page_number: int) -> str:
        self.calls.append("vision_ocr")
        return self.ocr_text or ""


class FakeStorage:
    """In-memory private storage double for tests (no Supabase calls)."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

    async def upload(self, path: str, data: bytes, content_type: str) -> None:
        self.objects[path] = data

    async def download(self, path: str) -> bytes:
        if path not in self.objects:
            from app.core.exceptions import ServiceUnavailableError
            raise ServiceUnavailableError("The stored file could not be read.")
        return self.objects[path]

    async def delete(self, path: str) -> None:
        self.deleted.append(path)
        self.objects.pop(path, None)

    async def signed_url(self, path: str, ttl_seconds: int) -> str:
        return f"https://storage.test/signed/{path}?ttl={ttl_seconds}"

    async def bucket_status(self) -> tuple[bool, str]:
        return True, "Private bucket 'study-materials' is reachable (test double)."


class MemoryStore:
    """In-memory implementation of the owner-scoped repository contract, used ONLY by tests."""

    def __init__(self) -> None:
        self.profiles: dict[str, dict] = {}
        self.preferences: dict[str, dict] = {}
        self.subjects: dict[str, dict] = {}
        self.documents: dict[str, dict] = {}
        self.jobs: dict[str, dict] = {}
        self.chapters: dict[str, dict] = {}
        self.topics: dict[str, dict] = {}
        self.chunks: dict[str, dict] = {}
        self.insights: dict[tuple, dict] = {}
        self.study_guides: dict[tuple, dict] = {}
        self.flashcards: dict[str, dict] = {}
        self.comparisons: dict[str, dict] = {}
        self.tutor_sessions: dict[str, dict] = {}
        self.tutor_messages: dict[str, dict] = {}
        self.quiz_sets: dict[str, dict] = {}
        self.quiz_questions: dict[str, dict] = {}
        self.quiz_answers: dict[str, dict] = {}
        self.attempts: dict[str, dict] = {}
        self.responses: dict[str, dict] = {}
        self.mastery: dict[tuple, dict] = {}
        self.revisions: dict[str, dict] = {}
        self.ai_usage: list[dict] = []
        self.heartbeats: dict[str, str] = {}

    # -------------------------------------------------------------- helpers
    @staticmethod
    def _id() -> str:
        return str(uuid.uuid4())

    def add_user(self, user_id: str, email: str = "learner@example.test") -> None:
        self.profiles[user_id] = {
            "id": user_id, "email": email, "full_name": "Test Learner", "avatar_url": None,
            "learner_category": "college", "timezone": "UTC", "created_at": NOW(), "updated_at": NOW(),
        }
        self.preferences[user_id] = {
            "id": self._id(), "user_id": user_id, "default_explanation_depth": "intermediate",
            "preferred_quiz_difficulty": "adaptive", "daily_study_goal_minutes": 45,
            "tutor_hint_strictness": "guided", "preferred_ai_provider": None,
            "created_at": NOW(), "updated_at": NOW(),
        }

    def _job_row(self, job: dict) -> dict:
        return {k: v for k, v in job.items()}

    # -------------------------------------------------------------- profile
    async def get_profile(self, user_id: str):
        return self.profiles.get(user_id)

    async def get_preferences(self, user_id: str):
        return self.preferences.get(user_id)

    async def update_profile(self, user_id: str, patch: dict):
        profile = self.profiles.get(user_id)
        if not profile:
            raise NotFoundError("Profile not found.")
        for key in ("full_name", "avatar_url", "learner_category", "timezone"):
            if key in patch and patch[key] is not None:
                profile[key] = patch[key]
        profile["updated_at"] = NOW()
        return profile

    async def update_preferences(self, user_id: str, patch: dict):
        prefs = self.preferences.get(user_id)
        if not prefs:
            raise NotFoundError("Preferences not found.")
        for key in ("default_explanation_depth", "preferred_quiz_difficulty", "daily_study_goal_minutes",
                    "tutor_hint_strictness", "preferred_ai_provider"):
            if key in patch:
                prefs[key] = patch[key]
        prefs["updated_at"] = NOW()
        return prefs

    async def quota_today(self, user_id: str):
        today = _today().isoformat()
        rows = [r for r in self.ai_usage if r["user_id"] == user_id and str(r["created_at"])[:10] == today]
        return float(sum(r["input_tokens"] + r["output_tokens"] for r in rows)), float(sum(r["estimated_cost_usd"] for r in rows))

    async def record_ai_usage(self, user_id: str, data: dict):
        self.ai_usage.append({"id": self._id(), "user_id": user_id, "created_at": NOW(), **data})

    async def ping(self) -> bool:
        return True

    # -------------------------------------------------------------- subjects
    def _subject_out(self, s: dict) -> dict:
        docs = [d for d in self.documents.values() if d["user_id"] == s["user_id"] and d["subject_id"] == s["id"]]
        topics = [t for t in self.topics.values() if t["user_id"] == s["user_id"] and t["subject_id"] == s["id"]]
        mastery = [m["mastery_score"] for m in self.mastery.values() if m["user_id"] == s["user_id"] and m["subject_id"] == s["id"]]
        return {**s, "document_count": len(docs), "topic_count": len(topics),
                "average_mastery_score": (sum(mastery) / len(mastery)) if mastery else None}

    async def list_subjects(self, user_id: str):
        rows = [self._subject_out(s) for s in self.subjects.values() if s["user_id"] == user_id]
        return sorted(rows, key=lambda s: s["created_at"], reverse=True)

    async def get_subject(self, user_id: str, subject_id: str):
        s = self.subjects.get(subject_id)
        if not s or s["user_id"] != user_id:
            raise NotFoundError("Subject not found.")
        return self._subject_out(s)

    async def create_subject(self, user_id: str, data: dict):
        from app.core.exceptions import ConflictError
        name = data["name"].strip()
        if any(s["user_id"] == user_id and s["name"].lower() == name.lower() for s in self.subjects.values()):
            raise ConflictError(f'You already have a subject named "{name}".')
        sid = self._id()
        row = {"id": sid, "user_id": user_id, "name": name, "description": data.get("description"),
               "color_hex": data.get("color_hex") or "#2DD4BF", "target_exam_date": data.get("target_exam_date"),
               "created_at": NOW(), "updated_at": NOW()}
        self.subjects[sid] = row
        return self._subject_out(row)

    async def update_subject(self, user_id: str, subject_id: str, data: dict):
        s = self.subjects.get(subject_id)
        if not s or s["user_id"] != user_id:
            raise NotFoundError("Subject not found.")
        from app.core.exceptions import ConflictError
        if "name" in data and data["name"] is not None:
            if any(x["user_id"] == user_id and x["id"] != subject_id and x["name"].lower() == data["name"].strip().lower() for x in self.subjects.values()):
                raise ConflictError("A subject with that name already exists.")
            s["name"] = data["name"].strip()
        for key in ("description", "color_hex", "target_exam_date"):
            if key in data and data[key] is not None:
                s[key] = data[key]
        if "description" in data and data["description"] is None:
            s["description"] = None
        s["updated_at"] = NOW()
        return self._subject_out(s)

    async def get_subject_storage_paths(self, user_id: str, subject_id: str):
        return [d["storage_path"] for d in self.documents.values() if d["user_id"] == user_id and d["subject_id"] == subject_id]

    async def delete_subject(self, user_id: str, subject_id: str) -> bool:
        s = self.subjects.get(subject_id)
        if not s or s["user_id"] != user_id:
            return False
        del self.subjects[subject_id]
        for doc in [d for d in self.documents.values() if d["subject_id"] == subject_id and d["user_id"] == user_id]:
            self._delete_doc_data(doc["id"])
        return True

    # -------------------------------------------------------------- documents
    def _delete_doc_data(self, document_id: str) -> None:
        for doc_id in [d for d, doc in self.documents.items() if doc["id"] == document_id]:
            del self.documents[doc_id]
        for key in [k for k, v in self.chapters.items() if v["document_id"] == document_id]:
            del self.chapters[key]
        for key in [k for k, v in self.topics.items() if v["document_id"] == document_id]:
            del self.topics[key]
        for key in [k for k, v in self.chunks.items() if v["document_id"] == document_id]:
            del self.chunks[key]
        for key in [k for k, v in self.jobs.items() if v["document_id"] == document_id]:
            del self.jobs[key]
        for key in [k for k, v in self.insights.items() if k[1] == document_id]:
            del self.insights[key]
        for key in [k for k, v in self.study_guides.items() if k[1] == document_id]:
            del self.study_guides[key]
        for key in [k for k, v in self.flashcards.items() if v["document_id"] == document_id]:
            del self.flashcards[key]
        for key in [k for k, v in self.comparisons.items() if v["document_a_id"] == document_id or v["document_b_id"] == document_id]:
            del self.comparisons[key]

    async def create_document_with_job(self, user_id: str, doc: dict, job_type: str):
        if any(
            d["user_id"] == user_id and d["subject_id"] == doc["subject_id"]
            and d["checksum_sha256"] == doc["checksum_sha256"] and d["processing_status"] != "failed"
            for d in self.documents.values()
        ):
            raise DuplicateDocumentError("This exact file is already uploaded in this subject.")
        did = self._id()
        document = {
            "id": did, "user_id": user_id, "subject_id": doc["subject_id"], "title": doc["title"],
            "original_filename": doc["original_filename"], "file_type": doc["file_type"],
            "mime_type": doc["mime_type"], "file_size_bytes": doc["file_size_bytes"],
            "checksum_sha256": doc["checksum_sha256"], "storage_path": doc["storage_path"],
            "page_count": None, "processing_status": "pending", "ocr_used": False,
            "summary_markdown": None, "embedding_provider": None, "embedding_model": None,
            "error_message": None, "processed_at": None, "created_at": NOW(), "updated_at": NOW(),
        }
        self.documents[did] = document
        job = {
            "id": self._id(), "user_id": user_id, "document_id": did, "job_type": job_type,
            "status": "pending", "current_step": "queued", "progress_percent": 0, "attempt_count": 0,
            "max_attempts": doc.get("max_attempts", 3), "next_run_at": NOW(), "locked_by": None,
            "locked_at": None, "started_at": None, "completed_at": None, "error_code": None,
            "error_message": None, "metadata": {}, "created_at": NOW(), "updated_at": NOW(),
        }
        self.jobs[job["id"]] = job
        return dict(document), self._job_row(job)

    async def list_documents(self, user_id: str, *, subject_id=None, processing_status=None, search=None):
        rows = [d for d in self.documents.values() if d["user_id"] == user_id]
        if subject_id:
            rows = [d for d in rows if d["subject_id"] == subject_id]
        if processing_status:
            rows = [d for d in rows if d["processing_status"] == processing_status]
        if search:
            q = search.lower()
            rows = [d for d in rows if q in d["title"].lower() or q in d["original_filename"].lower()]
        return sorted([dict(d) for d in rows], key=lambda d: d["created_at"], reverse=True)

    async def get_document(self, user_id: str, document_id: str):
        d = self.documents.get(document_id)
        if not d or d["user_id"] != user_id:
            raise NotFoundError("Document not found.")
        return dict(d)

    async def get_chapters(self, user_id: str, document_id: str):
        rows = [dict(c) for c in self.chapters.values() if c["user_id"] == user_id and c["document_id"] == document_id]
        return sorted(rows, key=lambda c: c["chapter_index"])

    async def get_topics_for_document(self, user_id: str, document_id: str):
        rows = []
        for t in self.topics.values():
            if t["user_id"] == user_id and t["document_id"] == document_id:
                m = self.mastery.get((user_id, t["id"]))
                rows.append({**t, "mastery_score": m["mastery_score"] if m else None,
                             "weakness_level": m["weakness_level"] if m else None})
        return sorted(rows, key=lambda t: (t.get("start_page") is None, t.get("start_page") or 0))

    def _latest_job(self, document_id: str):
        jobs = [j for j in self.jobs.values() if j["document_id"] == document_id]
        return max(jobs, key=lambda j: j["created_at"]) if jobs else None

    async def get_document_detail(self, user_id: str, document_id: str):
        document = await self.get_document(user_id, document_id)
        chapters = await self.get_chapters(user_id, document_id)
        topics = await self.get_topics_for_document(user_id, document_id)
        job = self._latest_job(document_id)
        latest = None
        if job:
            latest = {k: job[k] for k in ("id", "document_id", "job_type", "status", "current_step",
                                          "progress_percent", "attempt_count", "error_code", "error_message", "created_at")}
        return {"document": document, "chapters": chapters, "topics": topics, "latest_job": latest}

    async def get_document_status(self, user_id: str, document_id: str):
        document = await self.get_document(user_id, document_id)
        job = self._latest_job(document_id)
        status = document["processing_status"]
        return {
            "document_id": document["id"], "processing_status": status, "ocr_used": document["ocr_used"],
            "page_count": document.get("page_count"),
            "current_step": (job or {}).get("current_step") or ("completed" if status == "completed" else "queued"),
            "progress_percent": int((job or {}).get("progress_percent") or (100 if status == "completed" else 0)),
            "attempt_count": int((job or {}).get("attempt_count") or 0),
            "error_message": document.get("error_message") or (job or {}).get("error_message"),
        }

    async def request_reprocess(self, user_id: str, document_id: str, job_type: str, max_attempts: int):
        await self.get_document(user_id, document_id)
        if any(j["user_id"] == user_id and j["document_id"] == document_id and j["status"] in ("pending", "processing") for j in self.jobs.values()):
            from app.core.exceptions import ConflictError
            raise ConflictError("A processing job is already active for this document.")
        d = self.documents[document_id]
        d.update({"processing_status": "pending", "error_message": None, "processed_at": None})
        job = {"id": self._id(), "user_id": user_id, "document_id": document_id, "job_type": job_type,
               "status": "pending", "current_step": "queued", "progress_percent": 0, "attempt_count": 0,
               "max_attempts": max_attempts, "next_run_at": NOW(), "locked_by": None, "locked_at": None,
               "started_at": None, "completed_at": None, "error_code": None, "error_message": None,
               "metadata": {}, "created_at": NOW(), "updated_at": NOW()}
        self.jobs[job["id"]] = job
        return {k: job[k] for k in ("id", "document_id", "status", "current_step", "progress_percent", "attempt_count", "error_message")}

    async def delete_document(self, user_id: str, document_id: str):
        d = self.documents.get(document_id)
        if not d or d["user_id"] != user_id:
            return None
        path = d["storage_path"]
        self._delete_doc_data(document_id)
        return path

    async def update_document_fields(self, user_id: str, document_id: str, fields: dict):
        d = self.documents.get(document_id)
        if not d or d["user_id"] != user_id:
            raise NotFoundError("Document not found.")
        for key in ("page_count", "ocr_used", "summary_markdown", "embedding_provider", "embedding_model",
                    "processing_status", "error_message", "processed_at", "title"):
            if key in fields:
                d[key] = fields[key]
        d["updated_at"] = NOW()
        return dict(d)

    # -------------------------------------------------------------- worker
    async def claim_job(self, worker_id: str, lease_seconds: int):
        now = datetime.now(UTC)
        candidates = []
        for job in self.jobs.values():
            if job["attempt_count"] >= job["max_attempts"]:
                continue
            if job["status"] == "pending":
                try:
                    nxt = datetime.fromisoformat(str(job["next_run_at"]))
                    if nxt.tzinfo is None:
                        nxt = nxt.replace(tzinfo=UTC)
                    if nxt > now:
                        continue
                except ValueError:
                    pass
                candidates.append(job)
            elif job["status"] == "processing":
                candidates.append(job)
        if not candidates:
            return None
        job = min(candidates, key=lambda j: j["created_at"])
        job.update({"status": "processing", "locked_by": worker_id, "locked_at": NOW(),
                    "started_at": job["started_at"] or NOW(), "attempt_count": job["attempt_count"] + 1,
                    "current_step": "claimed", "progress_percent": 5, "error_code": None, "error_message": None})
        doc = self.documents.get(job["document_id"])
        if doc:
            doc.update({"processing_status": "processing", "error_message": None})
        return dict(job)

    async def update_job(self, job_id: str, fields: dict):
        job = self.jobs.get(job_id)
        if not job:
            return
        for key in ("current_step", "progress_percent", "status", "error_code", "error_message",
                    "next_run_at", "locked_by", "locked_at", "completed_at", "metadata"):
            if key in fields:
                job[key] = fields[key]
        job["updated_at"] = NOW()

    async def mark_job_completed(self, job_id: str, user_id: str, document_id: str):
        job = self.jobs.get(job_id)
        if job:
            job.update({"status": "completed", "current_step": "completed", "progress_percent": 100,
                        "locked_by": None, "locked_at": None, "completed_at": NOW(), "error_code": None,
                        "error_message": None})
        doc = self.documents.get(document_id)
        if doc and doc["user_id"] == user_id:
            doc.update({"processing_status": "completed", "processed_at": NOW(), "error_message": None})

    async def mark_job_failed(self, job_id: str, user_id: str, document_id: str, *, error_code: str, error_message: str):
        job = self.jobs.get(job_id)
        if job:
            job.update({"status": "failed", "locked_by": None, "locked_at": None, "completed_at": NOW(),
                        "error_code": error_code, "error_message": error_message[:500]})
        doc = self.documents.get(document_id)
        if doc and doc["user_id"] == user_id:
            doc.update({"processing_status": "failed", "error_message": error_message[:500], "processed_at": None})

    async def release_job_for_retry(self, job_id: str, user_id: str, document_id: str, *, next_run_at: str,
                                    error_code: str, error_message: str):
        job = self.jobs.get(job_id)
        if job:
            job.update({"status": "pending", "locked_by": None, "locked_at": None, "next_run_at": next_run_at,
                        "error_code": error_code, "error_message": error_message[:500]})
        doc = self.documents.get(document_id)
        if doc and doc["user_id"] == user_id:
            doc.update({"processing_status": "pending", "error_message": error_message[:500]})

    async def replace_document_knowledge(self, user_id: str, document_id: str, subject_id: str, *,
                                         chapters: list[dict], topics: list[dict], chunks: list[dict]):
        for key in [k for k, v in self.chunks.items() if v["document_id"] == document_id]:
            del self.chunks[key]
        for key in [k for k, v in self.chapters.items() if v["document_id"] == document_id]:
            del self.chapters[key]
        for key in [k for k, v in self.topics.items() if v["document_id"] == document_id]:
            del self.topics[key]
        chapter_ids: dict[int, str] = {}
        for chapter in chapters:
            cid = self._id()
            self.chapters[cid] = {"id": cid, "user_id": user_id, "document_id": document_id, **chapter, "created_at": NOW()}
            chapter_ids[chapter["chapter_index"]] = cid
        topic_ids: dict[int, str] = {}
        for topic in topics:
            tid = self._id()
            chapter_idx = topic.get("chapter_index")
            self.topics[tid] = {"id": tid, "user_id": user_id, "subject_id": subject_id, "document_id": document_id,
                                "chapter_id": chapter_ids.get(chapter_idx), **{k: v for k, v in topic.items() if k != "chapter_index"},
                                "importance_weight": 1.0, "created_at": NOW(), "updated_at": NOW()}
            if chapter_idx is not None and chapter_idx not in topic_ids:
                topic_ids[chapter_idx] = tid
        for chunk in chunks:
            chunk_id = self._id()
            chapter_idx = (chunk.get("metadata") or {}).get("chapter_index", 0)
            self.chunks[chunk_id] = {"id": chunk_id, "user_id": user_id, "subject_id": subject_id,
                                     "document_id": document_id, "chapter_id": chapter_ids.get(chapter_idx),
                                     "topic_id": topic_ids.get(chapter_idx), **chunk, "created_at": NOW()}

    async def upsert_worker_heartbeat(self, worker_id: str):
        self.heartbeats[worker_id] = NOW()

    async def get_latest_worker_heartbeat(self):
        if not self.heartbeats:
            return None
        wid, ts = max(self.heartbeats.items(), key=lambda item: item[1])
        return {"worker_id": wid, "last_seen_at": ts}

    async def list_document_chunks(self, user_id: str, document_id: str, *, limit: int = 400):
        rows = [dict(c) for c in self.chunks.values() if c["user_id"] == user_id and c["document_id"] == document_id]
        return sorted(rows, key=lambda c: c["chunk_index"])[:limit]

    async def get_chunks_for_generation(self, user_id: str, subject_id: str, *, document_id=None, topic_id=None, limit: int = 24):
        rows = [dict(c) for c in self.chunks.values() if c["user_id"] == user_id and c["subject_id"] == subject_id]
        if document_id:
            rows = [c for c in rows if c["document_id"] == document_id]
        if topic_id:
            rows = [c for c in rows if c.get("topic_id") == topic_id]
        rows.sort(key=lambda c: (c["document_id"], c["chunk_index"]))
        return rows[:limit]

    async def get_chunk_count(self, user_id: str, document_id: str) -> int:
        return len([c for c in self.chunks.values() if c["user_id"] == user_id and c["document_id"] == document_id])

    async def retrieve_chunks(self, user_id: str, query_embedding: list[float], *, subject_id=None, document_id=None,
                              topic_id=None, match_count: int = 8, threshold: float = 0.25):
        scored = []
        for c in self.chunks.values():
            if c["user_id"] != user_id:
                continue
            if subject_id and c["subject_id"] != subject_id:
                continue
            if document_id and c["document_id"] != document_id:
                continue
            if topic_id and c.get("topic_id") != topic_id:
                continue
            sim = cosine(query_embedding, c.get("embedding") or [])
            if sim >= threshold:
                scored.append((sim, c))
        scored.sort(key=lambda item: item[0], reverse=True)
        result = []
        for sim, c in scored[: min(match_count, 25)]:
            result.append({
                "chunk_id": c["id"], "document_id": c["document_id"], "subject_id": c["subject_id"],
                "chapter_id": c.get("chapter_id"), "topic_id": c.get("topic_id"),
                "page_number": c["page_number"], "page_end": c.get("page_end"), "content": c["content"],
                "metadata": c.get("metadata") or {}, "similarity": sim,
            })
        return result

    # -------------------------------------------------------------- insights
    async def upsert_insight(self, user_id: str, document_id: str, insight_type: str, scope_key: str,
                             payload: dict, *, ai_provider=None, ai_model=None):
        key = (user_id, document_id, insight_type, scope_key)
        existing = self.insights.get(key)
        row = {"id": existing["id"] if existing else self._id(), "user_id": user_id,
               "document_id": document_id, "insight_type": insight_type, "scope_key": scope_key,
               "payload": payload, "ai_provider": ai_provider, "ai_model": ai_model,
               "created_at": existing["created_at"] if existing else NOW(), "updated_at": NOW()}
        self.insights[key] = row
        return dict(row)

    async def get_insight(self, user_id: str, document_id: str, insight_type: str, scope_key: str = "full"):
        row = self.insights.get((user_id, document_id, insight_type, scope_key))
        return {**row, "generated_at": row["updated_at"]} if row else None

    async def list_insights(self, user_id: str, document_id: str):
        rows = [dict(r) for k, r in self.insights.items() if k[0] == user_id and k[1] == document_id]
        return sorted(rows, key=lambda r: r["updated_at"], reverse=True)

    async def put_study_guide(self, user_id: str, document_id: str, data: dict):
        key = (user_id, document_id)
        existing = self.study_guides.get(key)
        row = {"id": existing["id"] if existing else self._id(), "user_id": user_id, "document_id": document_id,
               **data, "created_at": existing["created_at"] if existing else NOW(), "updated_at": NOW()}
        self.study_guides[key] = row
        return dict(row)

    async def get_study_guide(self, user_id: str, document_id: str):
        row = self.study_guides.get((user_id, document_id))
        return dict(row) if row else None

    # -------------------------------------------------------------- flashcards
    async def list_flashcards(self, user_id: str, document_id=None):
        rows = [dict(c) for c in self.flashcards.values() if c["user_id"] == user_id and (not document_id or c["document_id"] == document_id)]
        return sorted(rows, key=lambda c: c["updated_at"], reverse=True)

    async def create_flashcard(self, user_id: str, document_id: str, front: str, back: str,
                               source_page=None, origin: str = "manual"):
        cid = self._id()
        row = {"id": cid, "user_id": user_id, "document_id": document_id, "front": front, "back": back,
               "source_page": source_page, "source_chunk_id": None, "origin": origin,
               "created_at": NOW(), "updated_at": NOW()}
        self.flashcards[cid] = row
        return dict(row)

    async def bulk_create_flashcards(self, user_id: str, document_id: str, cards: list[dict]):
        return [await self.create_flashcard(user_id, document_id, c["front"], c["back"],
                                            source_page=c.get("page_number"), origin="ai") for c in cards]

    async def update_flashcard(self, user_id: str, card_id: str, front: str, back: str):
        card = self.flashcards.get(card_id)
        if not card or card["user_id"] != user_id:
            raise NotFoundError("Flashcard not found.")
        card.update({"front": front, "back": back, "updated_at": NOW()})
        return dict(card)

    async def delete_flashcard(self, user_id: str, card_id: str) -> bool:
        card = self.flashcards.get(card_id)
        if not card or card["user_id"] != user_id:
            return False
        del self.flashcards[card_id]
        return True

    # -------------------------------------------------------------- comparisons
    async def create_comparison(self, user_id: str, doc_a: str, doc_b: str, payload: dict, provider, model):
        cid = self._id()
        row = {"id": cid, "user_id": user_id, "document_a_id": doc_a, "document_b_id": doc_b,
               "payload": payload, "ai_provider": provider, "ai_model": model, "created_at": NOW()}
        self.comparisons[cid] = row
        return dict(row)

    async def get_comparison(self, user_id: str, comparison_id: str):
        row = self.comparisons.get(comparison_id)
        return dict(row) if row and row["user_id"] == user_id else None

    # -------------------------------------------------------------- topics
    async def list_topics(self, user_id: str, *, subject_id=None, document_id=None):
        rows = []
        for t in self.topics.values():
            if t["user_id"] != user_id:
                continue
            if subject_id and t["subject_id"] != subject_id:
                continue
            if document_id and t["document_id"] != document_id:
                continue
            s = self.subjects.get(t["subject_id"])
            d = self.documents.get(t["document_id"])
            m = self.mastery.get((user_id, t["id"]))
            rows.append({**t, "subject_name": s["name"] if s else None,
                         "document_title": d["title"] if d else None,
                         "mastery_score": m["mastery_score"] if m else None,
                         "weakness_level": m["weakness_level"] if m else None,
                         "accuracy_rate": m["accuracy_rate"] if m else None,
                         "attempts_count": m["attempts_count"] if m else None,
                         "incorrect_count": m["incorrect_count"] if m else None,
                         "correct_count": m["correct_count"] if m else None,
                         "misconception_tags": m["misconception_tags"] if m else None})
        return sorted(rows, key=lambda t: (t.get("start_page") is None, t.get("start_page") or 0))

    async def get_topic(self, user_id: str, topic_id: str):
        t = self.topics.get(topic_id)
        if not t or t["user_id"] != user_id:
            raise NotFoundError("Topic not found.")
        s = self.subjects.get(t["subject_id"])
        return {**t, "subject_name": s["name"] if s else None}

    # -------------------------------------------------------------- tutor
    async def create_tutor_session(self, user_id: str, data: dict):
        sid = self._id()
        row = {"id": sid, "user_id": user_id, "subject_id": data["subject_id"],
               "document_id": data.get("document_id"), "topic_id": data.get("topic_id"),
               "title": data["title"], "mode": data.get("mode", "socratic"), "status": "active",
               "understanding_level": "exploring", "message_count": 0, "last_message_at": None,
               "created_at": NOW(), "updated_at": NOW()}
        self.tutor_sessions[sid] = row
        return dict(row)

    async def list_tutor_sessions(self, user_id: str, *, subject_id=None, status=None):
        rows = [dict(s) for s in self.tutor_sessions.values() if s["user_id"] == user_id]
        if subject_id:
            rows = [s for s in rows if s["subject_id"] == subject_id]
        if status:
            rows = [s for s in rows if s["status"] == status]
        return sorted(rows, key=lambda s: s["updated_at"], reverse=True)

    async def get_tutor_session(self, user_id: str, session_id: str, *, lock: bool = False):
        s = self.tutor_sessions.get(session_id)
        if not s or s["user_id"] != user_id:
            raise NotFoundError("Tutor session not found.")
        return dict(s)

    async def list_tutor_messages(self, user_id: str, session_id: str):
        rows = [dict(m) for m in self.tutor_messages.values() if m["user_id"] == user_id and m["session_id"] == session_id]
        return sorted(rows, key=lambda m: m["sequence_number"])

    async def add_tutor_message(self, user_id: str, session_id: str, data: dict):
        await self.get_tutor_session(user_id, session_id)
        existing = await self.list_tutor_messages(user_id, session_id)
        seq = (existing[-1]["sequence_number"] + 1) if existing else 1
        mid = self._id()
        row = {"id": mid, "session_id": session_id, "user_id": user_id, "sequence_number": seq,
               "role": data["role"], "content": data["content"], "is_hint": bool(data.get("is_hint", False)),
               "hint_level": int(data.get("hint_level", 0)),
               "detected_misconception": data.get("detected_misconception"),
               "understanding_verified": bool(data.get("understanding_verified", False)),
               "source_citations": data.get("source_citations") or [],
               "ai_provider": data.get("ai_provider"), "ai_model": data.get("ai_model"), "created_at": NOW()}
        self.tutor_messages[mid] = row
        s = self.tutor_sessions[session_id]
        s["message_count"] = len(existing) + 1
        s["last_message_at"] = NOW()
        s["updated_at"] = NOW()
        return dict(row)

    async def update_tutor_session(self, user_id: str, session_id: str, fields: dict):
        s = self.tutor_sessions.get(session_id)
        if not s or s["user_id"] != user_id:
            raise NotFoundError("Tutor session not found.")
        for key in ("status", "title", "understanding_level"):
            if key in fields and fields[key] is not None:
                s[key] = fields[key]
        s["updated_at"] = NOW()
        return dict(s)

    # -------------------------------------------------------------- quizzes
    async def create_quiz(self, user_id: str, quiz: dict, questions: list[dict]):
        qsid = self._id()
        quiz_set = {"id": qsid, "user_id": user_id, "subject_id": quiz["subject_id"],
                    "document_id": quiz.get("document_id"), "topic_id": quiz.get("topic_id"),
                    "title": quiz["title"], "difficulty": quiz["difficulty"], "quiz_type": quiz["quiz_type"],
                    "question_count": quiz["question_count"], "source_chunk_ids": quiz.get("source_chunk_ids") or [],
                    "ai_provider": quiz.get("ai_provider") or "unknown", "ai_model": quiz.get("ai_model") or "unknown",
                    "created_at": NOW()}
        self.quiz_sets[qsid] = quiz_set
        saved = []
        for index, q in enumerate(questions):
            qid = self._id()
            row = {"id": qid, "quiz_set_id": qsid, "user_id": user_id, "topic_id": q.get("topic_id"),
                   "question_index": index, "question_type": q["question_type"], "difficulty": q["difficulty"],
                   "prompt": q["prompt"], "options": q.get("options"),
                   "source_chunk_ids": q.get("source_chunk_ids") or [],
                   "source_page_numbers": q.get("source_page_numbers") or [], "created_at": NOW()}
            self.quiz_questions[qid] = row
            self.quiz_answers[qid] = {"question_id": qid, "quiz_set_id": qsid, "user_id": user_id,
                                      "correct_answer": q["correct_answer"],
                                      "grading_rubric": q.get("grading_rubric"),
                                      "explanation": q["explanation"], "created_at": NOW()}
            saved.append(dict(row))
        return {"quiz_set": dict(quiz_set), "questions": saved}

    async def list_quiz_sets(self, user_id: str, *, subject_id=None):
        rows = []
        for qs in self.quiz_sets.values():
            if qs["user_id"] != user_id or (subject_id and qs["subject_id"] != subject_id):
                continue
            s = self.subjects.get(qs["subject_id"])
            d = self.documents.get(qs["document_id"]) if qs.get("document_id") else None
            attempts = [a for a in self.attempts.values() if a["user_id"] == user_id and a["quiz_set_id"] == qs["id"]]
            evaluated = [a["score_percentage"] for a in attempts if a["status"] == "evaluated"]
            rows.append({**qs, "subject_name": s["name"] if s else None,
                         "document_title": d["title"] if d else None, "attempts_count": len(attempts),
                         "best_score": max(evaluated) if evaluated else None})
        return sorted(rows, key=lambda q: q["created_at"], reverse=True)

    async def get_quiz(self, user_id: str, quiz_set_id: str):
        qs = self.quiz_sets.get(quiz_set_id)
        if not qs or qs["user_id"] != user_id:
            raise NotFoundError("Quiz not found.")
        s = self.subjects.get(qs["subject_id"])
        d = self.documents.get(qs["document_id"]) if qs.get("document_id") else None
        questions = []
        for q in self.quiz_questions.values():
            if q["user_id"] == user_id and q["quiz_set_id"] == quiz_set_id:
                questions.append({k: q[k] for k in ("id", "quiz_set_id", "question_index", "question_type", "difficulty",
                                                    "prompt", "options", "source_page_numbers", "topic_id")})
        questions.sort(key=lambda q: q["question_index"])
        return {"quiz_set": {**qs, "subject_name": s["name"] if s else None,
                             "document_title": d["title"] if d else None},
                "questions": questions}

    async def get_quiz_with_answers(self, user_id: str, quiz_set_id: str):
        data = await self.get_quiz(user_id, quiz_set_id)
        answers = [dict(a) for a in self.quiz_answers.values() if a["user_id"] == user_id and a["quiz_set_id"] == quiz_set_id]
        return {**data, "answers": answers}

    async def create_attempt(self, user_id: str, quiz_set_id: str, total_questions: int):
        aid = self._id()
        row = {"id": aid, "user_id": user_id, "quiz_set_id": quiz_set_id, "status": "in_progress",
               "total_questions": total_questions, "correct_count": 0, "score_percentage": 0,
               "started_at": NOW(), "submitted_at": None, "duration_seconds": None,
               "created_at": NOW(), "updated_at": NOW()}
        self.attempts[aid] = row
        return dict(row)

    async def get_attempt(self, user_id: str, attempt_id: str, *, for_update: bool = False):
        a = self.attempts.get(attempt_id)
        if not a or a["user_id"] != user_id:
            raise NotFoundError("Quiz attempt not found.")
        return dict(a)

    async def list_attempts(self, user_id: str, *, quiz_set_id=None):
        rows = [dict(a) for a in self.attempts.values() if a["user_id"] == user_id and (not quiz_set_id or a["quiz_set_id"] == quiz_set_id)]
        return sorted(rows, key=lambda a: a["created_at"], reverse=True)

    async def insert_quiz_responses(self, user_id: str, attempt: dict, responses: list[dict]):
        if any(r["user_id"] == user_id and r["attempt_id"] == attempt["id"] for r in self.responses.values()):
            raise AttemptAlreadySubmittedError("This attempt was already submitted.")
        for r in responses:
            rid = self._id()
            self.responses[rid] = {"id": rid, "attempt_id": attempt["id"], "quiz_set_id": attempt["quiz_set_id"],
                                   "user_id": user_id, **r, "evaluated_at": NOW()}

    async def update_attempt_result(self, user_id: str, attempt_id: str, *, correct_count: float,
                                    score_percentage: float, duration_seconds):
        a = self.attempts.get(attempt_id)
        if not a or a["user_id"] != user_id:
            raise NotFoundError("Quiz attempt not found.")
        a.update({"status": "evaluated", "correct_count": correct_count, "score_percentage": score_percentage,
                  "submitted_at": a["submitted_at"] or NOW(), "duration_seconds": duration_seconds, "updated_at": NOW()})
        return dict(a)

    async def get_attempt_breakdown(self, user_id: str, attempt_id: str):
        rows = []
        for r in self.responses.values():
            if r["user_id"] != user_id or r["attempt_id"] != attempt_id:
                continue
            q = self.quiz_questions.get(r["question_id"], {})
            a = self.quiz_answers.get(r["question_id"], {})
            rows.append({"question_id": r["question_id"], "user_answer": r["user_answer"],
                         "is_correct": r["is_correct"], "score_awarded": r["score_awarded"],
                         "ai_feedback": r.get("ai_feedback"), "misconception_detected": r.get("misconception_detected"),
                         "topic_id": r.get("topic_id"), "correct_answer": a.get("correct_answer"),
                         "explanation": a.get("explanation"), "prompt": q.get("prompt"),
                         "question_type": q.get("question_type"), "question_index": q.get("question_index", 0),
                         "options": q.get("options"), "source_page_numbers": q.get("source_page_numbers") or []})
        return sorted(rows, key=lambda r: r["question_index"])

    async def get_topic_mastery(self, user_id: str, topic_id: str):
        m = self.mastery.get((user_id, topic_id))
        return dict(m) if m else None

    async def upsert_topic_mastery(self, user_id: str, subject_id: str, topic_id: str, values: dict):
        row = {"id": self._id(), "user_id": user_id, "subject_id": subject_id, "topic_id": topic_id,
               **values, "last_assessed_at": NOW(), "created_at": NOW(), "updated_at": NOW()}
        self.mastery[(user_id, topic_id)] = row
        return dict(row)

    # -------------------------------------------------------------- revision
    async def create_revision_task(self, user_id: str, data: dict):
        tid = self._id()
        scheduled = data["scheduled_for"]
        row = {"id": tid, "user_id": user_id, "subject_id": data.get("subject_id"),
               "topic_id": data.get("topic_id"), "source_quiz_attempt_id": data.get("source_quiz_attempt_id"),
               "title": data["title"], "status": "pending", "priority": int(data.get("priority", 2)),
               "scheduled_for": str(scheduled)[:10], "completed_at": None, "rescheduled_count": 0,
               "interval_days": int(data.get("interval_days", 1)), "ease_factor": float(data.get("ease_factor", 2.5)),
               "repetition_number": int(data.get("repetition_number", 0)), "last_recall_quality": None,
               "notes": data.get("notes"), "created_at": NOW(), "updated_at": NOW()}
        self.revisions[tid] = row
        return dict(row)

    def _revision_out(self, row: dict) -> dict:
        out = dict(row)
        s = self.subjects.get(row.get("subject_id")) if row.get("subject_id") else None
        t = self.topics.get(row.get("topic_id")) if row.get("topic_id") else None
        out["subject_name"] = s["name"] if s else None
        out["topic_name"] = t["name"] if t else None
        return out

    async def list_revision_tasks(self, user_id: str, *, subject_id=None):
        rows = [self._revision_out(r) for r in self.revisions.values()
                if r["user_id"] == user_id and (not subject_id or r.get("subject_id") == subject_id)]
        return sorted(rows, key=lambda r: (r["scheduled_for"], r["created_at"]))

    async def get_revision_task(self, user_id: str, task_id: str):
        r = self.revisions.get(task_id)
        if not r or r["user_id"] != user_id:
            raise NotFoundError("Revision task not found.")
        return self._revision_out(r)

    async def update_revision_task(self, user_id: str, task_id: str, fields: dict):
        r = self.revisions.get(task_id)
        if not r or r["user_id"] != user_id:
            raise NotFoundError("Revision task not found.")
        for key in ("title", "status", "priority", "scheduled_for", "notes", "rescheduled_count",
                    "interval_days", "ease_factor", "repetition_number", "completed_at", "last_recall_quality"):
            if key in fields:
                r[key] = str(fields[key])[:10] if key == "scheduled_for" else fields[key]
        r["updated_at"] = NOW()
        return self._revision_out(r)

    async def delete_revision_task(self, user_id: str, task_id: str) -> bool:
        r = self.revisions.get(task_id)
        if not r or r["user_id"] != user_id:
            return False
        del self.revisions[task_id]
        return True

    # -------------------------------------------------------------- analytics
    async def mastery_details(self, user_id: str, *, subject_id=None):
        rows = []
        for m in self.mastery.values():
            if m["user_id"] != user_id or (subject_id and m["subject_id"] != subject_id):
                continue
            t = self.topics.get(m["topic_id"], {})
            s = self.subjects.get(m["subject_id"], {})
            rows.append({"topic_id": m["topic_id"], "topic_name": t.get("name", "Topic"),
                         "subject_id": m["subject_id"], "subject_name": s.get("name", "Subject"),
                         "mastery_score": m["mastery_score"], "accuracy_rate": m["accuracy_rate"],
                         "attempts_count": m["attempts_count"], "correct_count": m["correct_count"],
                         "incorrect_count": m["incorrect_count"], "weakness_level": m["weakness_level"],
                         "misconception_tags": m.get("misconception_tags") or [],
                         "last_assessed_at": m.get("last_assessed_at")})
        return sorted(rows, key=lambda r: r["mastery_score"])

    async def analytics_overview(self, user_id: str, *, subject_id=None):
        mastery = await self.mastery_details(user_id, subject_id=subject_id)
        attempts = [a for a in self.attempts.values()
                    if a["user_id"] == user_id and a["status"] == "evaluated"
                    and (not subject_id or self.quiz_sets.get(a["quiz_set_id"], {}).get("subject_id") == subject_id)]
        due = [r for r in self.revisions.values()
               if r["user_id"] == user_id and r["status"] == "pending"
               and r["scheduled_for"] <= _today().isoformat()
               and (not subject_id or r.get("subject_id") == subject_id)]
        subjects = [s for s in self.subjects.values() if s["user_id"] == user_id]
        total_seconds = sum(int(a.get("duration_seconds") or 0) for a in attempts)
        return {
            "has_activity": bool(attempts) or bool(mastery),
            "overall_mastery_score": round(sum(m["mastery_score"] for m in mastery) / len(mastery), 2) if mastery else 0,
            "average_accuracy_percent": round(sum(a["score_percentage"] for a in attempts) / len(attempts), 2) if attempts else 0,
            "total_study_minutes": round(total_seconds / 60),
            "quizzes_completed": len(attempts),
            "due_revisions_count": len(due),
            "active_subjects_count": len(subjects),
        }

    async def analytics_trends(self, user_id: str, *, days: int = 30, subject_id=None):
        today = _today()
        points = []
        for offset in range(days - 1, -1, -1):
            day = (today - timedelta(days=offset)).isoformat()
            attempts = [a for a in self.attempts.values()
                        if a["user_id"] == user_id and a["status"] == "evaluated"
                        and str(a.get("submitted_at") or "")[:10] == day
                        and (not subject_id or self.quiz_sets.get(a["quiz_set_id"], {}).get("subject_id") == subject_id)]
            points.append({
                "date": day,
                "accuracy_percent": round(sum(a["score_percentage"] for a in attempts) / len(attempts), 2) if attempts else 0.0,
                "study_minutes": round(sum(int(a.get("duration_seconds") or 0) for a in attempts) / 60),
                "quizzes_taken": len(attempts),
            })
        return points
