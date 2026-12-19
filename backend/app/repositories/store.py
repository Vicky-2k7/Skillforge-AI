from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import (
    AttemptAlreadySubmittedError,
    ConflictError,
    DuplicateDocumentError,
    NotFoundError,
)

JSON_KEYS = {"payload", "options", "metadata", "structured_sections", "source_citations", "source_page_numbers"}
VECTOR_KEYS = {"embedding", "query_embedding"}


def _clean(value: Any) -> Any:
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_clean(v) for v in value]
    return value


def _row(mapping: Any) -> dict[str, Any]:
    data = dict(mapping)
    for key in list(data.keys()):
        value = data[key]
        if key in JSON_KEYS and isinstance(value, str):
            try:
                data[key] = json.loads(value)
            except json.JSONDecodeError:
                pass
        elif key == "embedding" and isinstance(value, str):
            data[key] = _parse_vector(value)
    return _clean(data)


def _parse_vector(value: str) -> list[float]:
    return [float(part) for part in value.strip("[]").split(",") if part.strip()]


def vector_literal(vector: list[float]) -> str:
    return "[" + ",".join(f"{float(x):.8f}" for x in vector) + "]"


def uuid_array(values: list[Any] | None) -> str:
    return "{" + ",".join(str(v) for v in (values or [])) + "}"


def int_array(values: list[int] | None) -> str:
    return "{" + ",".join(str(int(v)) for v in (values or [])) + "}"


def json_text(value: Any) -> str:
    return json.dumps(value if value is not None else {})


class PostgresStore:
    """Owner-scoped PostgreSQL repository.

    `user_session` runs as the RLS-restricted `authenticated` role with the JWT subject set.
    `privileged_session` is used only for protected system tables (answer keys, jobs, usage,
    worker heartbeats, quota reads and protected writes).
    """

    def __init__(self, user_session: AsyncSession, privileged_session: AsyncSession | None = None) -> None:
        self.db = user_session
        self.privileged = privileged_session or user_session

    async def _one(self, sql: str, params: dict[str, Any] | None = None, *, privileged: bool = False) -> dict[str, Any] | None:
        result = await (self.privileged if privileged else self.db).execute(text(sql), params or {})
        mapping = result.mappings().first()
        return _row(mapping) if mapping else None

    async def _all(self, sql: str, params: dict[str, Any] | None = None, *, privileged: bool = False) -> list[dict[str, Any]]:
        result = await (self.privileged if privileged else self.db).execute(text(sql), params or {})
        return [_row(mapping) for mapping in result.mappings().all()]

    async def _exec(self, sql: str, params: dict[str, Any] | None = None, *, privileged: bool = False) -> None:
        await (self.privileged if privileged else self.db).execute(text(sql), params or {})

    # ------------------------------------------------------------------ profile
    async def get_profile(self, user_id: str) -> dict[str, Any] | None:
        return await self._one("SELECT * FROM public.profiles WHERE id = CAST(:uid AS uuid)", {"uid": user_id}, privileged=True)

    async def get_preferences(self, user_id: str) -> dict[str, Any] | None:
        return await self._one(
            "SELECT * FROM public.learning_preferences WHERE user_id = CAST(:uid AS uuid)",
            {"uid": user_id}, privileged=True,
        )

    async def update_profile(self, user_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        allowed = {"full_name", "avatar_url", "learner_category", "timezone"}
        fields = {k: v for k, v in patch.items() if k in allowed and v is not None}
        if not fields:
            row = await self.get_profile(user_id)
            if not row:
                raise NotFoundError("Profile not found.")
            return row
        sets = ", ".join(f"{key} = :{key}" for key in fields)
        row = await self._one(
            f"UPDATE public.profiles SET {sets}, updated_at = now() WHERE id = CAST(:uid AS uuid) RETURNING *",
            {**fields, "uid": user_id}, privileged=True,
        )
        if not row:
            raise NotFoundError("Profile not found.")
        return row

    async def update_preferences(self, user_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        allowed = {
            "default_explanation_depth", "preferred_quiz_difficulty", "daily_study_goal_minutes",
            "tutor_hint_strictness", "preferred_ai_provider",
        }
        fields = {k: v for k, v in patch.items() if k in allowed}
        if "preferred_ai_provider" in fields and fields["preferred_ai_provider"] is None:
            fields["preferred_ai_provider"] = None
        if not fields:
            row = await self.get_preferences(user_id)
            if not row:
                raise NotFoundError("Preferences not found.")
            return row
        sets = ", ".join(f"{key} = :{key}" for key in fields)
        row = await self._one(
            f"UPDATE public.learning_preferences SET {sets}, updated_at = now() WHERE user_id = CAST(:uid AS uuid) RETURNING *",
            {**fields, "uid": user_id}, privileged=True,
        )
        if not row:
            raise NotFoundError("Preferences not found.")
        return row

    async def quota_today(self, user_id: str) -> tuple[float, float]:
        row = await self._one(
            """
            SELECT COALESCE(SUM(total_tokens), 0) AS tokens, COALESCE(SUM(estimated_cost_usd), 0) AS cost
            FROM public.ai_usage
            WHERE user_id = CAST(:uid AS uuid) AND created_at >= date_trunc('day', now())
            """,
            {"uid": user_id}, privileged=True,
        )
        return float(row["tokens"] if row else 0), float(row["cost"] if row else 0)

    async def record_ai_usage(self, user_id: str, data: dict[str, Any]) -> None:
        await self._exec(
            """
            INSERT INTO public.ai_usage
                (user_id, feature, provider, model, operation, input_tokens, output_tokens,
                 estimated_cost_usd, latency_ms, status, reference_id)
            VALUES (CAST(:uid AS uuid), :feature, :provider, :model, :operation, :input_tokens,
                    :output_tokens, :estimated_cost_usd, :latency_ms, :status,
                    CAST(:reference_id AS uuid))
            """,
            {"uid": user_id, "reference_id": data.get("reference_id"), **{k: v for k, v in data.items() if k != "reference_id"}},
            privileged=True,
        )

    # ------------------------------------------------------------------ subjects
    _SUBJECT_SELECT = """
        SELECT s.*,
            (SELECT count(*) FROM public.documents d WHERE d.user_id = s.user_id AND d.subject_id = s.id) AS document_count,
            (SELECT count(*) FROM public.topics t WHERE t.user_id = s.user_id AND t.subject_id = s.id) AS topic_count,
            (SELECT AVG(tm.mastery_score) FROM public.topic_mastery tm WHERE tm.user_id = s.user_id AND tm.subject_id = s.id) AS average_mastery_score
        FROM public.subjects s
    """

    async def list_subjects(self, user_id: str) -> list[dict[str, Any]]:
        return await self._all(
            self._SUBJECT_SELECT + " WHERE s.user_id = CAST(:uid AS uuid) ORDER BY s.created_at DESC",
            {"uid": user_id},
        )

    async def get_subject(self, user_id: str, subject_id: str) -> dict[str, Any]:
        row = await self._one(
            self._SUBJECT_SELECT + " WHERE s.user_id = CAST(:uid AS uuid) AND s.id = CAST(:sid AS uuid)",
            {"uid": user_id, "sid": subject_id},
        )
        if not row:
            raise NotFoundError("Subject not found.")
        return row

    async def create_subject(self, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
        try:
            row = await self._one(
                """
                INSERT INTO public.subjects (user_id, name, description, color_hex, target_exam_date)
                VALUES (CAST(:uid AS uuid), :name, :description, :color_hex, CAST(:target_exam_date AS date))
                RETURNING id
                """,
                {"uid": user_id, "name": data["name"], "description": data.get("description"),
                 "color_hex": data.get("color_hex") or "#2DD4BF", "target_exam_date": data.get("target_exam_date")},
            )
        except IntegrityError as exc:
            raise ConflictError(f'You already have a subject named "{data["name"]}".') from exc
        assert row
        return await self.get_subject(user_id, row["id"])

    async def update_subject(self, user_id: str, subject_id: str, data: dict[str, Any]) -> dict[str, Any]:
        fields = {k: v for k, v in data.items() if k in {"name", "description", "color_hex", "target_exam_date"} and v is not None}
        if "description" in data and data["description"] is None:
            fields["description"] = None
        if fields:
            sets = []
            params: dict[str, Any] = {"uid": user_id, "sid": subject_id}
            for key, value in fields.items():
                if key == "target_exam_date":
                    sets.append("target_exam_date = CAST(:target_exam_date AS date)")
                else:
                    sets.append(f"{key} = :{key}")
                params[key] = value
            try:
                await self._exec(
                    f"UPDATE public.subjects SET {', '.join(sets)}, updated_at = now() WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:sid AS uuid)",
                    params,
                )
            except IntegrityError as exc:
                raise ConflictError("A subject with that name already exists.") from exc
        return await self.get_subject(user_id, subject_id)

    async def get_subject_storage_paths(self, user_id: str, subject_id: str) -> list[str]:
        rows = await self._all(
            "SELECT storage_path FROM public.documents WHERE user_id = CAST(:uid AS uuid) AND subject_id = CAST(:sid AS uuid)",
            {"uid": user_id, "sid": subject_id},
        )
        return [row["storage_path"] for row in rows]

    async def delete_subject(self, user_id: str, subject_id: str) -> bool:
        row = await self._one(
            "DELETE FROM public.subjects WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:sid AS uuid) RETURNING id",
            {"uid": user_id, "sid": subject_id},
        )
        return row is not None

    # ------------------------------------------------------------------ documents
    async def create_document_with_job(self, user_id: str, doc: dict[str, Any], job_type: str) -> tuple[dict[str, Any], dict[str, Any]]:
        max_attempts = int(doc.get("max_attempts", 3))
        doc_params = {k: v for k, v in doc.items() if k != "max_attempts"}
        try:
            document = await self._one(
                """
                INSERT INTO public.documents
                    (user_id, subject_id, title, original_filename, file_type, mime_type,
                     file_size_bytes, checksum_sha256, storage_path, processing_status)
                VALUES (CAST(:uid AS uuid), CAST(:subject_id AS uuid), :title, :original_filename, :file_type,
                        :mime_type, :file_size_bytes, :checksum_sha256, :storage_path, 'pending')
                RETURNING *
                """,
                {"uid": user_id, **doc_params},
            )
            assert document
            job = await self._one(
                """
                INSERT INTO public.processing_jobs (user_id, document_id, job_type, max_attempts)
                VALUES (CAST(:uid AS uuid), CAST(:doc_id AS uuid), :job_type, :max_attempts)
                RETURNING *
                """,
                {"uid": user_id, "doc_id": document["id"], "job_type": job_type,
                 "max_attempts": max_attempts},
                privileged=True,
            )
        except IntegrityError as exc:
            raise DuplicateDocumentError(
                "This exact file is already uploaded in this subject."
            ) from exc
        assert job
        return document, job

    async def list_documents(self, user_id: str, *, subject_id: str | None = None,
                             processing_status: str | None = None, search: str | None = None) -> list[dict[str, Any]]:
        clauses = ["user_id = CAST(:uid AS uuid)"]
        params: dict[str, Any] = {"uid": user_id}
        if subject_id:
            clauses.append("subject_id = CAST(:sid AS uuid)")
            params["sid"] = subject_id
        if processing_status:
            clauses.append("processing_status = :status")
            params["status"] = processing_status
        if search:
            clauses.append("(title ILIKE :search OR original_filename ILIKE :search)")
            params["search"] = f"%{search.strip()}%"
        return await self._all(
            f"SELECT * FROM public.documents WHERE {' AND '.join(clauses)} ORDER BY created_at DESC",
            params,
        )

    async def get_document(self, user_id: str, document_id: str) -> dict[str, Any]:
        row = await self._one(
            "SELECT * FROM public.documents WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)",
            {"uid": user_id, "did": document_id},
        )
        if not row:
            raise NotFoundError("Document not found.")
        return row

    async def get_chapters(self, user_id: str, document_id: str) -> list[dict[str, Any]]:
        return await self._all(
            "SELECT * FROM public.chapters WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid) ORDER BY chapter_index",
            {"uid": user_id, "did": document_id},
        )

    async def get_topics_for_document(self, user_id: str, document_id: str) -> list[dict[str, Any]]:
        return await self._all(
            """
            SELECT t.*, tm.mastery_score, tm.weakness_level
            FROM public.topics t
            LEFT JOIN public.topic_mastery tm ON tm.user_id = t.user_id AND tm.topic_id = t.id
            WHERE t.user_id = CAST(:uid AS uuid) AND t.document_id = CAST(:did AS uuid)
            ORDER BY t.start_page NULLS LAST, t.created_at
            """,
            {"uid": user_id, "did": document_id},
        )

    async def get_document_detail(self, user_id: str, document_id: str) -> dict[str, Any]:
        document = await self.get_document(user_id, document_id)
        chapters = await self.get_chapters(user_id, document_id)
        topics = await self.get_topics_for_document(user_id, document_id)
        latest_job = await self._one(
            """
            SELECT id, document_id, job_type, status, current_step, progress_percent, attempt_count,
                   error_code, error_message, created_at
            FROM public.processing_jobs
            WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)
            ORDER BY created_at DESC LIMIT 1
            """,
            {"uid": user_id, "did": document_id}, privileged=True,
        )
        return {"document": document, "chapters": chapters, "topics": topics, "latest_job": latest_job}

    async def get_document_status(self, user_id: str, document_id: str) -> dict[str, Any]:
        document = await self.get_document(user_id, document_id)
        job = await self._one(
            """
            SELECT status, current_step, progress_percent, attempt_count, error_message, error_code
            FROM public.processing_jobs
            WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)
            ORDER BY created_at DESC LIMIT 1
            """,
            {"uid": user_id, "did": document_id}, privileged=True,
        )
        return {
            "document_id": document["id"],
            "processing_status": document["processing_status"],
            "ocr_used": document["ocr_used"],
            "page_count": document.get("page_count"),
            "current_step": (job or {}).get("current_step") or ("completed" if document["processing_status"] == "completed" else "queued"),
            "progress_percent": int((job or {}).get("progress_percent") or (100 if document["processing_status"] == "completed" else 0)),
            "attempt_count": int((job or {}).get("attempt_count") or 0),
            "error_message": document.get("error_message") or (job or {}).get("error_message"),
        }

    async def request_reprocess(self, user_id: str, document_id: str, job_type: str, max_attempts: int) -> dict[str, Any]:
        await self.get_document(user_id, document_id)
        active = await self._one(
            """
            SELECT id FROM public.processing_jobs
            WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)
              AND status IN ('pending', 'processing')
            LIMIT 1
            """,
            {"uid": user_id, "did": document_id}, privileged=True,
        )
        if active:
            raise ConflictError("A processing job is already active for this document.")
        await self._exec(
            """
            UPDATE public.documents SET processing_status = 'pending', error_message = NULL, processed_at = NULL
            WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)
            """,
            {"uid": user_id, "did": document_id},
        )
        job = await self._one(
            """
            INSERT INTO public.processing_jobs (user_id, document_id, job_type, max_attempts)
            VALUES (CAST(:uid AS uuid), CAST(:did AS uuid), :job_type, :max_attempts)
            RETURNING id, document_id, status, current_step, progress_percent, attempt_count, error_message
            """,
            {"uid": user_id, "did": document_id, "job_type": job_type, "max_attempts": max_attempts},
            privileged=True,
        )
        return job or {}

    async def delete_document(self, user_id: str, document_id: str) -> str | None:
        row = await self._one(
            "DELETE FROM public.documents WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid) RETURNING storage_path",
            {"uid": user_id, "did": document_id},
        )
        if not row:
            return None
        return row["storage_path"]

    async def update_document_fields(self, user_id: str, document_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        allowed = {"page_count", "ocr_used", "summary_markdown", "embedding_provider", "embedding_model",
                   "processing_status", "error_message", "processed_at", "title"}
        clean = {k: v for k, v in fields.items() if k in allowed}
        if clean:
            sets = ", ".join(f"{k} = :{k}" for k in clean)
            await self._exec(
                f"UPDATE public.documents SET {sets}, updated_at = now() WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)",
                {"uid": user_id, "did": document_id, **clean},
            )
        return await self.get_document(user_id, document_id)

    # ------------------------------------------------------------------ worker
    async def claim_job(self, worker_id: str, lease_seconds: int) -> dict[str, Any] | None:
        job = await self._one(
            """
            WITH candidate AS (
                SELECT id FROM public.processing_jobs
                WHERE attempt_count < max_attempts
                  AND (
                    (status = 'pending' AND next_run_at <= now())
                    OR (status = 'processing' AND locked_at < now() - make_interval(secs => :lease))
                  )
                ORDER BY created_at ASC
                FOR UPDATE SKIP LOCKED
                LIMIT 1
            )
            UPDATE public.processing_jobs j
            SET status = 'processing', locked_by = :wid, locked_at = now(),
                started_at = COALESCE(j.started_at, now()),
                attempt_count = j.attempt_count + 1,
                current_step = 'claimed', progress_percent = 5,
                error_code = NULL, error_message = NULL
            FROM candidate c WHERE j.id = c.id
            RETURNING j.*
            """,
            {"wid": worker_id, "lease": lease_seconds}, privileged=True,
        )
        if not job:
            return None
        await self._exec(
            "UPDATE public.documents SET processing_status = 'processing', error_message = NULL WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)",
            {"uid": job["user_id"], "did": job["document_id"]}, privileged=True,
        )
        return job

    async def update_job(self, job_id: str, fields: dict[str, Any]) -> None:
        allowed = {"current_step", "progress_percent", "status", "error_code", "error_message", "next_run_at",
                   "locked_by", "locked_at", "completed_at", "metadata"}
        clean = {k: v for k, v in fields.items() if k in allowed}
        if not clean:
            return
        sets = []
        params: dict[str, Any] = {"jid": job_id}
        for key, value in clean.items():
            if key == "metadata":
                sets.append("metadata = CAST(:metadata AS jsonb)")
                params[key] = json_text(value)
            else:
                sets.append(f"{key} = :{key}")
                params[key] = value
        await self._exec(
            f"UPDATE public.processing_jobs SET {', '.join(sets)}, updated_at = now() WHERE id = CAST(:jid AS uuid)",
            params, privileged=True,
        )

    async def mark_job_completed(self, job_id: str, user_id: str, document_id: str) -> None:
        await self._exec(
            """
            UPDATE public.processing_jobs
            SET status = 'completed', current_step = 'completed', progress_percent = 100,
                locked_by = NULL, locked_at = NULL, completed_at = now(), error_code = NULL, error_message = NULL,
                updated_at = now()
            WHERE id = CAST(:jid AS uuid) AND user_id = CAST(:uid AS uuid)
            """,
            {"jid": job_id, "uid": user_id}, privileged=True,
        )
        await self._exec(
            """
            UPDATE public.documents
            SET processing_status = 'completed', processed_at = now(), error_message = NULL, updated_at = now()
            WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)
            """,
            {"uid": user_id, "did": document_id}, privileged=True,
        )

    async def mark_job_failed(self, job_id: str, user_id: str, document_id: str, *, error_code: str, error_message: str) -> None:
        await self._exec(
            """
            UPDATE public.processing_jobs
            SET status = 'failed', locked_by = NULL, locked_at = NULL, completed_at = now(),
                error_code = :code, error_message = :message, updated_at = now()
            WHERE id = CAST(:jid AS uuid) AND user_id = CAST(:uid AS uuid)
            """,
            {"jid": job_id, "uid": user_id, "code": error_code, "message": error_message[:500]}, privileged=True,
        )
        await self._exec(
            """
            UPDATE public.documents
            SET processing_status = 'failed', error_message = :message, processed_at = NULL, updated_at = now()
            WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)
            """,
            {"uid": user_id, "did": document_id, "message": error_message[:500]}, privileged=True,
        )

    async def release_job_for_retry(self, job_id: str, user_id: str, document_id: str, *, next_run_at: str,
                                    error_code: str, error_message: str) -> None:
        await self._exec(
            """
            UPDATE public.processing_jobs
            SET status = 'pending', locked_by = NULL, locked_at = NULL, next_run_at = CAST(:next_run AS timestamptz),
                error_code = :code, error_message = :message, updated_at = now()
            WHERE id = CAST(:jid AS uuid) AND user_id = CAST(:uid AS uuid)
            """,
            {"jid": job_id, "uid": user_id, "next_run": next_run_at, "code": error_code,
             "message": error_message[:500]}, privileged=True,
        )
        await self._exec(
            "UPDATE public.documents SET processing_status = 'pending', error_message = :message WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:did AS uuid)",
            {"uid": user_id, "did": document_id, "message": error_message[:500]}, privileged=True,
        )

    async def replace_document_knowledge(self, user_id: str, document_id: str, subject_id: str, *,
                                         chapters: list[dict[str, Any]], topics: list[dict[str, Any]],
                                         chunks: list[dict[str, Any]]) -> None:
        db = self.db
        await db.execute(
            text("DELETE FROM public.document_chunks WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)"),
            {"uid": user_id, "did": document_id},
        )
        await db.execute(
            text("DELETE FROM public.chapters WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)"),
            {"uid": user_id, "did": document_id},
        )
        await db.execute(
            text("DELETE FROM public.topics WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)"),
            {"uid": user_id, "did": document_id},
        )
        chapter_ids: dict[int, str] = {}
        for chapter in chapters:
            row = await self._one(
                """
                INSERT INTO public.chapters (user_id, document_id, chapter_index, title, start_page, end_page, summary)
                VALUES (CAST(:uid AS uuid), CAST(:did AS uuid), :idx, :title, :start, :end, :summary)
                RETURNING id
                """,
                {"uid": user_id, "did": document_id, "idx": chapter["chapter_index"], "title": chapter["title"],
                 "start": chapter.get("start_page"), "end": chapter.get("end_page"), "summary": chapter.get("summary")},
            )
            if row:
                chapter_ids[chapter["chapter_index"]] = row["id"]
        topic_ids_by_chapter: dict[int, str] = {}
        for topic in topics:
            chapter_id = chapter_ids.get(topic.get("chapter_index"))
            row = await self._one(
                """
                INSERT INTO public.topics (user_id, subject_id, document_id, chapter_id, name, slug, description, start_page, end_page)
                VALUES (CAST(:uid AS uuid), CAST(:sid AS uuid), CAST(:did AS uuid), CAST(:cid AS uuid), :name, :slug, :description, :start, :end)
                RETURNING id
                """,
                {"uid": user_id, "sid": subject_id, "did": document_id, "cid": chapter_id, "name": topic["name"],
                 "slug": topic["slug"], "description": topic.get("description"), "start": topic.get("start_page"),
                 "end": topic.get("end_page")},
            )
            if row and topic.get("chapter_index") is not None and topic["chapter_index"] not in topic_ids_by_chapter:
                topic_ids_by_chapter[topic["chapter_index"]] = row["id"]
        for chunk in chunks:
            chapter_idx = (chunk.get("metadata") or {}).get("chapter_index", 0)
            await self._exec(
                """
                INSERT INTO public.document_chunks
                    (user_id, subject_id, document_id, chapter_id, topic_id, chunk_index, page_number, page_end,
                     content, token_count, metadata, embedding)
                VALUES (CAST(:uid AS uuid), CAST(:sid AS uuid), CAST(:did AS uuid), CAST(:cid AS uuid), CAST(:tid AS uuid),
                        :idx, :page, :page_end, :content, :tokens, CAST(:metadata AS jsonb), CAST(:embedding AS vector))
                """,
                {"uid": user_id, "sid": subject_id, "did": document_id, "cid": chapter_ids.get(chapter_idx),
                 "tid": topic_ids_by_chapter.get(chapter_idx), "idx": chunk["chunk_index"], "page": chunk["page_number"],
                 "page_end": chunk.get("page_end") or chunk["page_number"], "content": chunk["content"],
                 "tokens": chunk["token_count"], "metadata": json_text(chunk.get("metadata") or {}),
                 "embedding": vector_literal(chunk["embedding"])},
            )

    async def upsert_worker_heartbeat(self, worker_id: str) -> None:
        await self._exec(
            """
            INSERT INTO public.worker_heartbeats (worker_id, last_seen_at)
            VALUES (:wid, now())
            ON CONFLICT (worker_id) DO UPDATE SET last_seen_at = now()
            """,
            {"wid": worker_id}, privileged=True,
        )

    async def get_latest_worker_heartbeat(self) -> dict[str, Any] | None:
        return await self._one(
            "SELECT worker_id, last_seen_at FROM public.worker_heartbeats ORDER BY last_seen_at DESC LIMIT 1",
            privileged=True,
        )

    # ------------------------------------------------------------------ RAG
    async def retrieve_chunks(self, user_id: str, query_embedding: list[float], *, subject_id: str | None = None,
                              document_id: str | None = None, topic_id: str | None = None,
                              match_count: int = 8, threshold: float = 0.25) -> list[dict[str, Any]]:
        rows = await self._all(
            """
            SELECT * FROM public.match_document_chunks(
                CAST(:emb AS vector), :cnt, CAST(:uid AS uuid), CAST(:sid AS uuid),
                CAST(:did AS uuid), CAST(:tid AS uuid), :threshold
            )
            """,
            {"emb": vector_literal(query_embedding), "cnt": match_count, "uid": user_id,
             "sid": subject_id, "did": document_id, "tid": topic_id, "threshold": threshold},
        )
        return rows

    async def get_chunk_count(self, user_id: str, document_id: str) -> int:
        row = await self._one(
            "SELECT count(*) AS c FROM public.document_chunks WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)",
            {"uid": user_id, "did": document_id},
        )
        return int((row or {}).get("c") or 0)

    # ------------------------------------------------------------------ insights
    async def upsert_insight(self, user_id: str, document_id: str, insight_type: str, scope_key: str,
                             payload: dict[str, Any], *, ai_provider: str | None = None,
                             ai_model: str | None = None) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.document_insights (user_id, document_id, insight_type, scope_key, payload, ai_provider, ai_model)
            VALUES (CAST(:uid AS uuid), CAST(:did AS uuid), :itype, :scope, CAST(:payload AS jsonb), :provider, :model)
            ON CONFLICT (user_id, document_id, insight_type, scope_key)
            DO UPDATE SET payload = EXCLUDED.payload, ai_provider = EXCLUDED.ai_provider,
                          ai_model = EXCLUDED.ai_model, updated_at = now()
            RETURNING *
            """,
            {"uid": user_id, "did": document_id, "itype": insight_type, "scope": scope_key,
             "payload": json_text(payload), "provider": ai_provider, "model": ai_model},
        )
        assert row
        return row

    async def get_insight(self, user_id: str, document_id: str, insight_type: str, scope_key: str = "full") -> dict[str, Any] | None:
        return await self._one(
            """
            SELECT *, updated_at AS generated_at FROM public.document_insights
            WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)
              AND insight_type = :itype AND scope_key = :scope
            """,
            {"uid": user_id, "did": document_id, "itype": insight_type, "scope": scope_key},
        )

    async def list_insights(self, user_id: str, document_id: str) -> list[dict[str, Any]]:
        return await self._all(
            """
            SELECT id, insight_type, scope_key, payload, ai_provider, ai_model, created_at, updated_at
            FROM public.document_insights
            WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)
            ORDER BY updated_at DESC
            """,
            {"uid": user_id, "did": document_id},
        )

    async def put_study_guide(self, user_id: str, document_id: str, data: dict[str, Any]) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.study_guides
                (user_id, document_id, title, content_markdown, structured_sections, source_citations, ai_provider, ai_model)
            VALUES (CAST(:uid AS uuid), CAST(:did AS uuid), :title, :content, CAST(:sections AS jsonb),
                    CAST(:citations AS jsonb), :provider, :model)
            ON CONFLICT (user_id, document_id) DO UPDATE SET
                title = EXCLUDED.title, content_markdown = EXCLUDED.content_markdown,
                structured_sections = EXCLUDED.structured_sections, source_citations = EXCLUDED.source_citations,
                ai_provider = EXCLUDED.ai_provider, ai_model = EXCLUDED.ai_model, updated_at = now()
            RETURNING *
            """,
            {"uid": user_id, "did": document_id, "title": data["title"], "content": data["content_markdown"],
             "sections": json_text(data.get("structured_sections") or []),
             "citations": json_text(data.get("source_citations") or []),
             "provider": data.get("ai_provider"), "model": data.get("ai_model")},
        )
        assert row
        return row

    async def get_study_guide(self, user_id: str, document_id: str) -> dict[str, Any] | None:
        return await self._one(
            "SELECT * FROM public.study_guides WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)",
            {"uid": user_id, "did": document_id},
        )

    # ------------------------------------------------------------------ flashcards
    async def list_flashcards(self, user_id: str, document_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"uid": user_id}
        clause = "user_id = CAST(:uid AS uuid)"
        if document_id:
            clause += " AND document_id = CAST(:did AS uuid)"
            params["did"] = document_id
        return await self._all(
            f"SELECT * FROM public.flashcards WHERE {clause} ORDER BY updated_at DESC", params
        )

    async def create_flashcard(self, user_id: str, document_id: str, front: str, back: str,
                               source_page: int | None = None, origin: str = "manual") -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.flashcards (user_id, document_id, front, back, source_page, origin)
            VALUES (CAST(:uid AS uuid), CAST(:did AS uuid), :front, :back, :page, :origin)
            RETURNING *
            """,
            {"uid": user_id, "did": document_id, "front": front, "back": back, "page": source_page, "origin": origin},
        )
        assert row
        return row

    async def bulk_create_flashcards(self, user_id: str, document_id: str, cards: list[dict[str, Any]]) -> list[dict[str, Any]]:
        created = []
        for card in cards:
            created.append(await self.create_flashcard(
                user_id, document_id, card["front"], card["back"],
                source_page=card.get("page_number"), origin="ai",
            ))
        return created

    async def update_flashcard(self, user_id: str, card_id: str, front: str, back: str) -> dict[str, Any]:
        row = await self._one(
            """
            UPDATE public.flashcards SET front = :front, back = :back, updated_at = now()
            WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:cid AS uuid) RETURNING *
            """,
            {"uid": user_id, "cid": card_id, "front": front, "back": back},
        )
        if not row:
            raise NotFoundError("Flashcard not found.")
        return row

    async def delete_flashcard(self, user_id: str, card_id: str) -> bool:
        row = await self._one(
            "DELETE FROM public.flashcards WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:cid AS uuid) RETURNING id",
            {"uid": user_id, "cid": card_id},
        )
        return row is not None

    # ------------------------------------------------------------------ comparisons
    async def create_comparison(self, user_id: str, doc_a: str, doc_b: str, payload: dict[str, Any],
                                provider: str | None, model: str | None) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.document_comparisons (user_id, document_a_id, document_b_id, payload, ai_provider, ai_model)
            VALUES (CAST(:uid AS uuid), CAST(:a AS uuid), CAST(:b AS uuid), CAST(:payload AS jsonb), :provider, :model)
            RETURNING *
            """,
            {"uid": user_id, "a": doc_a, "b": doc_b, "payload": json_text(payload), "provider": provider, "model": model},
        )
        assert row
        return row

    async def get_comparison(self, user_id: str, comparison_id: str) -> dict[str, Any] | None:
        return await self._one(
            "SELECT * FROM public.document_comparisons WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:cid AS uuid)",
            {"uid": user_id, "cid": comparison_id},
        )

    # ------------------------------------------------------------------ topics
    async def list_topics(self, user_id: str, *, subject_id: str | None = None,
                          document_id: str | None = None) -> list[dict[str, Any]]:
        clauses = ["t.user_id = CAST(:uid AS uuid)"]
        params: dict[str, Any] = {"uid": user_id}
        if subject_id:
            clauses.append("t.subject_id = CAST(:sid AS uuid)")
            params["sid"] = subject_id
        if document_id:
            clauses.append("t.document_id = CAST(:did AS uuid)")
            params["did"] = document_id
        return await self._all(
            f"""
            SELECT t.*, s.name AS subject_name, d.title AS document_title,
                   tm.mastery_score, tm.weakness_level, tm.accuracy_rate, tm.attempts_count,
                   tm.incorrect_count, tm.correct_count, tm.misconception_tags
            FROM public.topics t
            JOIN public.subjects s ON s.user_id = t.user_id AND s.id = t.subject_id
            JOIN public.documents d ON d.user_id = t.user_id AND d.id = t.document_id
            LEFT JOIN public.topic_mastery tm ON tm.user_id = t.user_id AND tm.topic_id = t.id
            WHERE {' AND '.join(clauses)}
            ORDER BY t.start_page NULLS LAST, t.created_at
            """,
            params,
        )

    async def get_topic(self, user_id: str, topic_id: str) -> dict[str, Any]:
        rows = await self._all(
            """
            SELECT t.*, s.name AS subject_name FROM public.topics t
            JOIN public.subjects s ON s.user_id = t.user_id AND s.id = t.subject_id
            WHERE t.user_id = CAST(:uid AS uuid) AND t.id = CAST(:tid AS uuid)
            """,
            {"uid": user_id, "tid": topic_id},
        )
        if not rows:
            raise NotFoundError("Topic not found.")
        return rows[0]

    # ------------------------------------------------------------------ tutor
    async def create_tutor_session(self, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.tutor_sessions (user_id, subject_id, document_id, topic_id, title, mode)
            VALUES (CAST(:uid AS uuid), CAST(:sid AS uuid), CAST(:did AS uuid), CAST(:tid AS uuid), :title, :mode)
            RETURNING *
            """,
            {"uid": user_id, "sid": data["subject_id"], "did": data.get("document_id"),
             "tid": data.get("topic_id"), "title": data["title"], "mode": data.get("mode", "socratic")},
        )
        assert row
        return row

    async def list_tutor_sessions(self, user_id: str, *, subject_id: str | None = None,
                                  status: str | None = None) -> list[dict[str, Any]]:
        clauses = ["user_id = CAST(:uid AS uuid)"]
        params: dict[str, Any] = {"uid": user_id}
        if subject_id:
            clauses.append("subject_id = CAST(:sid AS uuid)")
            params["sid"] = subject_id
        if status:
            clauses.append("status = :status")
            params["status"] = status
        return await self._all(
            f"SELECT * FROM public.tutor_sessions WHERE {' AND '.join(clauses)} ORDER BY updated_at DESC",
            params,
        )

    async def get_tutor_session(self, user_id: str, session_id: str, *, lock: bool = False) -> dict[str, Any]:
        suffix = " FOR UPDATE" if lock else ""
        row = await self._one(
            f"SELECT * FROM public.tutor_sessions WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:sid AS uuid){suffix}",
            {"uid": user_id, "sid": session_id},
        )
        if not row:
            raise NotFoundError("Tutor session not found.")
        return row

    async def list_tutor_messages(self, user_id: str, session_id: str) -> list[dict[str, Any]]:
        return await self._all(
            """
            SELECT * FROM public.tutor_messages
            WHERE user_id = CAST(:uid AS uuid) AND session_id = CAST(:sid AS uuid)
            ORDER BY sequence_number ASC
            """,
            {"uid": user_id, "sid": session_id},
        )

    async def add_tutor_message(self, user_id: str, session_id: str, data: dict[str, Any]) -> dict[str, Any]:
        await self.get_tutor_session(user_id, session_id, lock=True)
        row = await self._one(
            """
            INSERT INTO public.tutor_messages
                (session_id, user_id, sequence_number, role, content, is_hint, hint_level,
                 detected_misconception, understanding_verified, source_citations, ai_provider, ai_model)
            SELECT CAST(:sid AS uuid), CAST(:uid AS uuid),
                   COALESCE(MAX(sequence_number), 0) + 1, :role, :content, :is_hint, :hint_level,
                   :misconception, :verified, CAST(:citations AS jsonb), :provider, :model
            FROM public.tutor_messages WHERE session_id = CAST(:sid AS uuid)
            RETURNING *
            """,
            {"sid": session_id, "uid": user_id, "role": data["role"], "content": data["content"],
             "is_hint": bool(data.get("is_hint", False)), "hint_level": int(data.get("hint_level", 0)),
             "misconception": data.get("detected_misconception"), "verified": bool(data.get("understanding_verified", False)),
             "citations": json_text(data.get("source_citations") or []),
             "provider": data.get("ai_provider"), "model": data.get("ai_model")},
        )
        assert row
        await self._exec(
            """
            UPDATE public.tutor_sessions
            SET message_count = (SELECT count(*) FROM public.tutor_messages WHERE session_id = CAST(:sid AS uuid)),
                last_message_at = now(), updated_at = now()
            WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:sid AS uuid)
            """,
            {"sid": session_id, "uid": user_id},
        )
        return row

    async def update_tutor_session(self, user_id: str, session_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        allowed = {"status", "title", "understanding_level"}
        clean = {k: v for k, v in fields.items() if k in allowed}
        if clean:
            sets = ", ".join(f"{k} = :{k}" for k in clean)
            await self._exec(
                f"UPDATE public.tutor_sessions SET {sets}, updated_at = now() WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:sid AS uuid)",
                {"uid": user_id, "sid": session_id, **clean},
            )
        return await self.get_tutor_session(user_id, session_id)

    # ------------------------------------------------------------------ quizzes
    async def create_quiz(self, user_id: str, quiz: dict[str, Any], questions: list[dict[str, Any]]) -> dict[str, Any]:
        quiz_set = await self._one(
            """
            INSERT INTO public.quiz_sets
                (user_id, subject_id, document_id, topic_id, title, difficulty, quiz_type, question_count,
                 source_chunk_ids, ai_provider, ai_model)
            VALUES (CAST(:uid AS uuid), CAST(:sid AS uuid), CAST(:did AS uuid), CAST(:tid AS uuid), :title, :difficulty,
                    :quiz_type, :question_count, CAST(:chunk_ids AS uuid[]), :provider, :model)
            RETURNING *
            """,
            {"uid": user_id, "sid": quiz["subject_id"], "did": quiz.get("document_id"), "tid": quiz.get("topic_id"),
             "title": quiz["title"], "difficulty": quiz["difficulty"], "quiz_type": quiz["quiz_type"],
             "question_count": quiz["question_count"], "chunk_ids": uuid_array(quiz.get("source_chunk_ids")),
             "provider": quiz.get("ai_provider") or "unknown", "model": quiz.get("ai_model") or "unknown"},
            privileged=True,
        )
        assert quiz_set
        saved: list[dict[str, Any]] = []
        for index, question in enumerate(questions):
            q = await self._one(
                """
                INSERT INTO public.quiz_questions
                    (quiz_set_id, user_id, topic_id, question_index, question_type, difficulty, prompt,
                     options, source_chunk_ids, source_page_numbers)
                VALUES (CAST(:qsid AS uuid), CAST(:uid AS uuid), CAST(:tid AS uuid), :idx, :qtype, :difficulty,
                        :prompt, CAST(:options AS jsonb), CAST(:chunk_ids AS uuid[]), CAST(:pages AS int[]))
                RETURNING *
                """,
                {"qsid": quiz_set["id"], "uid": user_id, "tid": question.get("topic_id"), "idx": index,
                 "qtype": question["question_type"], "difficulty": question["difficulty"], "prompt": question["prompt"],
                 "options": json_text(question.get("options")) if question.get("options") is not None else None,
                 "chunk_ids": uuid_array(question.get("source_chunk_ids")),
                 "pages": int_array(question.get("source_page_numbers"))},
                privileged=True,
            )
            assert q
            await self._exec(
                """
                INSERT INTO public.quiz_question_answers (question_id, quiz_set_id, user_id, correct_answer, grading_rubric, explanation)
                VALUES (CAST(:qid AS uuid), CAST(:qsid AS uuid), CAST(:uid AS uuid), :correct, :rubric, :explanation)
                """,
                {"qid": q["id"], "qsid": quiz_set["id"], "uid": user_id,
                 "correct": question["correct_answer"], "rubric": question.get("grading_rubric"),
                 "explanation": question["explanation"]},
                privileged=True,
            )
            saved.append(q)
        return {"quiz_set": quiz_set, "questions": saved}

    async def list_quiz_sets(self, user_id: str, *, subject_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"uid": user_id}
        clause = "qs.user_id = CAST(:uid AS uuid)"
        if subject_id:
            clause += " AND qs.subject_id = CAST(:sid AS uuid)"
            params["sid"] = subject_id
        return await self._all(
            f"""
            SELECT qs.*, s.name AS subject_name, d.title AS document_title,
                   (SELECT count(*) FROM public.quiz_attempts a WHERE a.user_id = qs.user_id AND a.quiz_set_id = qs.id) AS attempts_count,
                   (SELECT MAX(a.score_percentage) FROM public.quiz_attempts a WHERE a.user_id = qs.user_id AND a.quiz_set_id = qs.id AND a.status = 'evaluated') AS best_score
            FROM public.quiz_sets qs
            JOIN public.subjects s ON s.user_id = qs.user_id AND s.id = qs.subject_id
            LEFT JOIN public.documents d ON d.user_id = qs.user_id AND d.id = qs.document_id
            WHERE {clause}
            ORDER BY qs.created_at DESC
            """,
            params,
        )

    async def get_quiz(self, user_id: str, quiz_set_id: str) -> dict[str, Any]:
        quiz_set = await self._one(
            """
            SELECT qs.*, s.name AS subject_name, d.title AS document_title
            FROM public.quiz_sets qs
            JOIN public.subjects s ON s.user_id = qs.user_id AND s.id = qs.subject_id
            LEFT JOIN public.documents d ON d.user_id = qs.user_id AND d.id = qs.document_id
            WHERE qs.user_id = CAST(:uid AS uuid) AND qs.id = CAST(:qid AS uuid)
            """,
            {"uid": user_id, "qid": quiz_set_id},
        )
        if not quiz_set:
            raise NotFoundError("Quiz not found.")
        questions = await self._all(
            """
            SELECT id, quiz_set_id, question_index, question_type, difficulty, prompt, options,
                   source_page_numbers, topic_id
            FROM public.quiz_questions
            WHERE user_id = CAST(:uid AS uuid) AND quiz_set_id = CAST(:qid AS uuid)
            ORDER BY question_index
            """,
            {"uid": user_id, "qid": quiz_set_id},
        )
        return {"quiz_set": quiz_set, "questions": questions}

    async def get_quiz_with_answers(self, user_id: str, quiz_set_id: str) -> dict[str, Any]:
        data = await self.get_quiz(user_id, quiz_set_id)
        answers = await self._all(
            """
            SELECT question_id, correct_answer, grading_rubric, explanation
            FROM public.quiz_question_answers
            WHERE user_id = CAST(:uid AS uuid) AND quiz_set_id = CAST(:qid AS uuid)
            """,
            {"uid": user_id, "qid": quiz_set_id}, privileged=True,
        )
        return {**data, "answers": answers}

    async def create_attempt(self, user_id: str, quiz_set_id: str, total_questions: int) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.quiz_attempts (user_id, quiz_set_id, total_questions)
            VALUES (CAST(:uid AS uuid), CAST(:qid AS uuid), :total)
            RETURNING *
            """,
            {"uid": user_id, "qid": quiz_set_id, "total": total_questions}, privileged=True,
        )
        assert row
        return row

    async def get_attempt(self, user_id: str, attempt_id: str, *, for_update: bool = False) -> dict[str, Any]:
        suffix = " FOR UPDATE" if for_update else ""
        row = await self._one(
            f"SELECT * FROM public.quiz_attempts WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:aid AS uuid){suffix}",
            {"uid": user_id, "aid": attempt_id}, privileged=True,
        )
        if not row:
            raise NotFoundError("Quiz attempt not found.")
        return row

    async def list_attempts(self, user_id: str, *, quiz_set_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"uid": user_id}
        clause = "user_id = CAST(:uid AS uuid)"
        if quiz_set_id:
            clause += " AND quiz_set_id = CAST(:qid AS uuid)"
            params["qid"] = quiz_set_id
        return await self._all(
            f"SELECT * FROM public.quiz_attempts WHERE {clause} ORDER BY created_at DESC", params, privileged=True
        )

    async def insert_quiz_responses(self, user_id: str, attempt: dict[str, Any], responses: list[dict[str, Any]]) -> None:
        existing = await self._one(
            "SELECT count(*) AS c FROM public.quiz_responses WHERE user_id = CAST(:uid AS uuid) AND attempt_id = CAST(:aid AS uuid)",
            {"uid": user_id, "aid": attempt["id"]}, privileged=True,
        )
        if existing and int(existing["c"]) > 0:
            raise AttemptAlreadySubmittedError("This attempt was already submitted.")
        for response in responses:
            await self._exec(
                """
                INSERT INTO public.quiz_responses
                    (attempt_id, quiz_set_id, question_id, user_id, topic_id, user_answer, is_correct,
                     score_awarded, ai_feedback, misconception_detected, response_time_seconds)
                VALUES (CAST(:aid AS uuid), CAST(:qsid AS uuid), CAST(:qid AS uuid), CAST(:uid AS uuid),
                        CAST(:tid AS uuid), :answer, :correct, :score, :feedback, :misconception, :rts)
                """,
                {"aid": attempt["id"], "qsid": attempt["quiz_set_id"], "qid": response["question_id"],
                 "uid": user_id, "tid": response.get("topic_id"), "answer": response["user_answer"],
                 "correct": bool(response["is_correct"]), "score": response["score_awarded"],
                 "feedback": response.get("ai_feedback"), "misconception": response.get("misconception_detected"),
                 "rts": response.get("response_time_seconds")},
                privileged=True,
            )

    async def update_attempt_result(self, user_id: str, attempt_id: str, *, correct_count: float,
                                    score_percentage: float, duration_seconds: int | None) -> dict[str, Any]:
        row = await self._one(
            """
            UPDATE public.quiz_attempts
            SET status = 'evaluated', correct_count = :correct, score_percentage = :score,
                submitted_at = COALESCE(submitted_at, now()), duration_seconds = :duration, updated_at = now()
            WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:aid AS uuid)
            RETURNING *
            """,
            {"uid": user_id, "aid": attempt_id, "correct": correct_count, "score": score_percentage,
             "duration": duration_seconds}, privileged=True,
        )
        assert row
        return row

    async def get_attempt_breakdown(self, user_id: str, attempt_id: str) -> list[dict[str, Any]]:
        return await self._all(
            """
            SELECT r.question_id, r.user_answer, r.is_correct, r.score_awarded, r.ai_feedback,
                   r.misconception_detected, r.topic_id,
                   a.correct_answer, a.explanation, q.prompt, q.question_type, q.question_index,
                   q.options, q.source_page_numbers
            FROM public.quiz_responses r
            JOIN public.quiz_questions q ON q.user_id = r.user_id AND q.id = r.question_id
            JOIN public.quiz_question_answers a ON a.user_id = r.user_id AND a.question_id = r.question_id
            WHERE r.user_id = CAST(:uid AS uuid) AND r.attempt_id = CAST(:aid AS uuid)
            ORDER BY q.question_index
            """,
            {"uid": user_id, "aid": attempt_id}, privileged=True,
        )

    async def get_topic_mastery(self, user_id: str, topic_id: str) -> dict[str, Any] | None:
        return await self._one(
            "SELECT * FROM public.topic_mastery WHERE user_id = CAST(:uid AS uuid) AND topic_id = CAST(:tid AS uuid)",
            {"uid": user_id, "tid": topic_id},
        )

    async def upsert_topic_mastery(self, user_id: str, subject_id: str, topic_id: str, values: dict[str, Any]) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.topic_mastery
                (user_id, subject_id, topic_id, mastery_score, accuracy_rate, attempts_count, correct_count,
                 incorrect_count, streak_count, weakness_level, misconception_tags, last_assessed_at)
            VALUES (CAST(:uid AS uuid), CAST(:sid AS uuid), CAST(:tid AS uuid), :mastery, :accuracy, :attempts,
                    :correct, :incorrect, :streak, :weakness, CAST(:tags AS text[]), now())
            ON CONFLICT (user_id, topic_id) DO UPDATE SET
                mastery_score = EXCLUDED.mastery_score, accuracy_rate = EXCLUDED.accuracy_rate,
                attempts_count = EXCLUDED.attempts_count, correct_count = EXCLUDED.correct_count,
                incorrect_count = EXCLUDED.incorrect_count, streak_count = EXCLUDED.streak_count,
                weakness_level = EXCLUDED.weakness_level, misconception_tags = EXCLUDED.misconception_tags,
                last_assessed_at = now(), updated_at = now()
            RETURNING *
            """,
            {"uid": user_id, "sid": subject_id, "tid": topic_id,
             "mastery": values["mastery_score"], "accuracy": values["accuracy_rate"],
             "attempts": values["attempts_count"], "correct": values["correct_count"],
             "incorrect": values["incorrect_count"], "streak": values["streak_count"],
             "weakness": values["weakness_level"], "tags": "{" + ",".join(
                 '"' + str(tag).replace('"', "") + '"' for tag in values.get("misconception_tags", [])
             ) + "}"},
        )
        assert row
        return row

    # ------------------------------------------------------------------ revision
    async def create_revision_task(self, user_id: str, data: dict[str, Any]) -> dict[str, Any]:
        row = await self._one(
            """
            INSERT INTO public.revision_tasks
                (user_id, subject_id, topic_id, source_quiz_attempt_id, title, priority, scheduled_for,
                 notes, interval_days, ease_factor, repetition_number)
            VALUES (CAST(:uid AS uuid), CAST(:sid AS uuid), CAST(:tid AS uuid), CAST(:attempt AS uuid), :title,
                    :priority, CAST(:scheduled_for AS date), :notes, :interval, :ease, :repetition)
            RETURNING *
            """,
            {"uid": user_id, "sid": data.get("subject_id"), "tid": data.get("topic_id"),
             "attempt": data.get("source_quiz_attempt_id"), "title": data["title"],
             "priority": int(data.get("priority", 2)), "scheduled_for": data["scheduled_for"],
             "notes": data.get("notes"), "interval": int(data.get("interval_days", 1)),
             "ease": float(data.get("ease_factor", 2.5)), "repetition": int(data.get("repetition_number", 0))},
        )
        assert row
        return row

    async def list_revision_tasks(self, user_id: str, *, subject_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"uid": user_id}
        clause = "rt.user_id = CAST(:uid AS uuid)"
        if subject_id:
            clause += " AND rt.subject_id = CAST(:sid AS uuid)"
            params["sid"] = subject_id
        return await self._all(
            f"""
            SELECT rt.*, s.name AS subject_name, t.name AS topic_name
            FROM public.revision_tasks rt
            LEFT JOIN public.subjects s ON s.user_id = rt.user_id AND s.id = rt.subject_id
            LEFT JOIN public.topics t ON t.user_id = rt.user_id AND t.id = rt.topic_id
            WHERE {clause}
            ORDER BY rt.scheduled_for ASC, rt.created_at ASC
            """,
            params,
        )

    async def get_revision_task(self, user_id: str, task_id: str) -> dict[str, Any]:
        rows = await self._all(
            """
            SELECT rt.*, s.name AS subject_name, t.name AS topic_name
            FROM public.revision_tasks rt
            LEFT JOIN public.subjects s ON s.user_id = rt.user_id AND s.id = rt.subject_id
            LEFT JOIN public.topics t ON t.user_id = rt.user_id AND t.id = rt.topic_id
            WHERE rt.user_id = CAST(:uid AS uuid) AND rt.id = CAST(:tid AS uuid)
            """,
            {"uid": user_id, "tid": task_id},
        )
        if not rows:
            raise NotFoundError("Revision task not found.")
        return rows[0]

    async def update_revision_task(self, user_id: str, task_id: str, fields: dict[str, Any]) -> dict[str, Any]:
        allowed = {"title", "status", "priority", "scheduled_for", "notes", "rescheduled_count",
                   "interval_days", "ease_factor", "repetition_number", "completed_at", "last_recall_quality"}
        clean = {k: v for k, v in fields.items() if k in allowed}
        if clean:
            sets = []
            params: dict[str, Any] = {"uid": user_id, "tid": task_id}
            for key, value in clean.items():
                if key == "scheduled_for":
                    sets.append("scheduled_for = CAST(:scheduled_for AS date)")
                else:
                    sets.append(f"{key} = :{key}")
                params[key] = value
            await self._exec(
                f"UPDATE public.revision_tasks SET {', '.join(sets)}, updated_at = now() WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:tid AS uuid)",
                params,
            )
        return await self.get_revision_task(user_id, task_id)

    async def delete_revision_task(self, user_id: str, task_id: str) -> bool:
        row = await self._one(
            "DELETE FROM public.revision_tasks WHERE user_id = CAST(:uid AS uuid) AND id = CAST(:tid AS uuid) RETURNING id",
            {"uid": user_id, "tid": task_id},
        )
        return row is not None

    # ------------------------------------------------------------------ analytics
    async def mastery_details(self, user_id: str, *, subject_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"uid": user_id}
        clause = "tm.user_id = CAST(:uid AS uuid)"
        if subject_id:
            clause += " AND tm.subject_id = CAST(:sid AS uuid)"
            params["sid"] = subject_id
        return await self._all(
            f"""
            SELECT tm.topic_id, t.name AS topic_name, tm.subject_id, s.name AS subject_name,
                   tm.mastery_score, tm.accuracy_rate, tm.attempts_count, tm.correct_count, tm.incorrect_count,
                   tm.weakness_level, tm.misconception_tags, tm.last_assessed_at
            FROM public.topic_mastery tm
            JOIN public.topics t ON t.user_id = tm.user_id AND t.id = tm.topic_id
            JOIN public.subjects s ON s.user_id = tm.user_id AND s.id = tm.subject_id
            WHERE {clause}
            ORDER BY tm.mastery_score ASC
            """,
            params,
        )

    async def analytics_overview(self, user_id: str, *, subject_id: str | None = None) -> dict[str, Any]:
        params: dict[str, Any] = {"uid": user_id, "sid": subject_id}
        subj_clause = " AND subject_id = CAST(:sid AS uuid)" if subject_id else ""
        mastery = await self._one(
            f"SELECT COALESCE(AVG(mastery_score), 0) AS avg_mastery FROM public.topic_mastery WHERE user_id = CAST(:uid AS uuid){subj_clause}",
            params,
        )
        attempts = await self._one(
            f"""
            SELECT COALESCE(AVG(score_percentage), 0) AS avg_accuracy, COUNT(*) AS cnt,
                   COALESCE(SUM(COALESCE(duration_seconds, 0)), 0) AS seconds
            FROM public.quiz_attempts
            WHERE user_id = CAST(:uid AS uuid) AND status = 'evaluated'{subj_clause}
            """,
            params, privileged=True,
        )
        sessions = await self._one(
            f"SELECT COALESCE(SUM(duration_seconds), 0) AS seconds FROM public.learning_sessions WHERE user_id = CAST(:uid AS uuid){subj_clause}",
            params,
        )
        due = await self._one(
            f"SELECT COUNT(*) AS c FROM public.revision_tasks WHERE user_id = CAST(:uid AS uuid) AND status = 'pending' AND scheduled_for <= CURRENT_DATE{subj_clause}",
            params,
        )
        subjects = await self._one(
            "SELECT COUNT(*) AS c FROM public.subjects WHERE user_id = CAST(:uid AS uuid)",
            {"uid": user_id},
        )
        quiz_count = int((attempts or {}).get("cnt") or 0)
        total_seconds = int((attempts or {}).get("seconds") or 0) + int((sessions or {}).get("seconds") or 0)
        return {
            "has_activity": quiz_count > 0 or total_seconds > 0 or float((mastery or {}).get("avg_mastery") or 0) > 0,
            "overall_mastery_score": round(float((mastery or {}).get("avg_mastery") or 0), 2),
            "average_accuracy_percent": round(float((attempts or {}).get("avg_accuracy") or 0), 2),
            "total_study_minutes": round(total_seconds / 60),
            "quizzes_completed": quiz_count,
            "due_revisions_count": int((due or {}).get("c") or 0),
            "active_subjects_count": int((subjects or {}).get("c") or 0),
        }

    async def analytics_trends(self, user_id: str, *, days: int = 30, subject_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"uid": user_id, "sid": subject_id, "since": (datetime.now(UTC) - timedelta(days=days - 1)).date()}
        subj_clause = " AND subject_id = CAST(:sid AS uuid)" if subject_id else ""
        rows = await self._all(
            f"""
            SELECT (submitted_at AT TIME ZONE 'UTC')::date AS day, AVG(score_percentage) AS accuracy,
                   COUNT(*) AS quizzes, COALESCE(SUM(COALESCE(duration_seconds, 0)), 0) / 60.0 AS minutes
            FROM public.quiz_attempts
            WHERE user_id = CAST(:uid AS uuid) AND status = 'evaluated' AND submitted_at >= CAST(:since AS date){subj_clause}
            GROUP BY 1 ORDER BY 1
            """,
            params, privileged=True,
        )
        session_rows = await self._all(
            f"""
            SELECT (started_at AT TIME ZONE 'UTC')::date AS day, COALESCE(SUM(duration_seconds), 0) / 60.0 AS minutes
            FROM public.learning_sessions
            WHERE user_id = CAST(:uid AS uuid) AND started_at >= CAST(:since AS date){subj_clause}
            GROUP BY 1
            """,
            params,
        )
        sessions_by_day = {str(r["day"]): float(r.get("minutes") or 0) for r in session_rows}
        attempts_by_day = {str(r["day"]): r for r in rows}
        points = []
        today = datetime.now(UTC).date()
        for offset in range(days - 1, -1, -1):
            day = today - timedelta(days=offset)
            key = day.isoformat()
            attempt = attempts_by_day.get(key)
            quiz_minutes = float(attempt.get("minutes") or 0) if attempt else 0.0
            points.append({
                "date": key,
                "accuracy_percent": round(float(attempt.get("accuracy") or 0), 2) if attempt else 0.0,
                "study_minutes": round(quiz_minutes + sessions_by_day.get(key, 0.0)),
                "quizzes_taken": int(attempt.get("quizzes") or 0) if attempt else 0,
            })
        return points

    # ------------------------------------------------------------------ chunks for prompts
    async def list_document_chunks(self, user_id: str, document_id: str, *, limit: int = 400) -> list[dict[str, Any]]:
        return await self._all(
            """
            SELECT id, document_id, chapter_id, topic_id, page_number, page_end, content, chunk_index
            FROM public.document_chunks
            WHERE user_id = CAST(:uid AS uuid) AND document_id = CAST(:did AS uuid)
            ORDER BY chunk_index LIMIT :limit
            """,
            {"uid": user_id, "did": document_id, "limit": limit},
        )

    async def get_chunks_for_generation(self, user_id: str, subject_id: str, *,
                                        document_id: str | None = None, topic_id: str | None = None,
                                        limit: int = 24) -> list[dict[str, Any]]:
        clauses = ["user_id = CAST(:uid AS uuid)", "subject_id = CAST(:sid AS uuid)"]
        params: dict[str, Any] = {"uid": user_id, "sid": subject_id, "limit": limit}
        if document_id:
            clauses.append("document_id = CAST(:did AS uuid)")
            params["did"] = document_id
        if topic_id:
            clauses.append("topic_id = CAST(:tid AS uuid)")
            params["tid"] = topic_id
        return await self._all(
            f"""
            SELECT id, document_id, topic_id, page_number, content
            FROM public.document_chunks
            WHERE {' AND '.join(clauses)}
            ORDER BY document_id, chunk_index LIMIT :limit
            """,
            params,
        )

    # ------------------------------------------------------------------ worker diagnostics
    async def ping(self) -> bool:
        row = await self._one("SELECT 1 AS ok", privileged=True)
        return bool(row)
