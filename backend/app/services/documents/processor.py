from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.config import Settings
from app.core.exceptions import (
    AIProviderError,
    ConfigurationError,
    ServiceUnavailableError,
)
from app.core.logging import get_logger
from app.services.ai.interfaces import ProviderError
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.prompts import BASE_SYSTEM, format_outline, format_sources
from app.services.ai.schemas import OutlineOutput, SummaryOutput
from app.services.documents.chunker import chunk_pages
from app.services.documents.extraction import ExtractionError, extract_document
from app.services.documents.structure import (
    OutlineChapter,
    OutlineTopic,
    heuristic_outline,
    slugify,
)
from app.services.storage import StorageService

log = get_logger(__name__)


class DocumentProcessor:
    """Real ingestion pipeline: download → extract → OCR → outline → chunk → embed → summarize."""

    def __init__(self, settings: Settings, store: Any, storage: StorageService,
                 orchestrator: AIOrchestrator) -> None:
        self.settings = settings
        self.store = store
        self.storage = storage
        self.ai = orchestrator

    async def _progress(self, job: dict, step: str, percent: int) -> None:
        await self.store.update_job(job["id"], {"current_step": step, "progress_percent": percent})

    async def process(self, job: dict) -> None:
        user_id = str(job["user_id"])
        document_id = str(job["document_id"])
        try:
            await self._run(job, user_id, document_id)
            await self.store.mark_job_completed(job["id"], user_id, document_id)
        except Exception as exc:  # noqa: BLE001 - mark and retry any unhandled job failure
            attempt = int(job.get("attempt_count") or 1)
            max_attempts = int(job.get("max_attempts") or self.settings.WORKER_MAX_ATTEMPTS)
            transient = isinstance(exc, (AIProviderError, ProviderError, ServiceUnavailableError))
            message = self._safe_error(exc)
            code = "TRANSIENT_ERROR" if transient else "PROCESSING_FAILED"
            if transient and attempt < max_attempts:
                delay = 30 * (2 ** (attempt - 1))
                next_run = (datetime.now(UTC) + timedelta(seconds=delay)).isoformat()
                await self.store.release_job_for_retry(
                    job["id"], user_id, document_id, next_run_at=next_run,
                    error_code=code, error_message=message,
                )
                log.warning("document_job_retry", extra={"event": "job_retry", "user_id": user_id})
            else:
                await self.store.mark_job_failed(
                    job["id"], user_id, document_id, error_code=code, error_message=message,
                )
                log.error("document_job_failed", extra={"event": "job_failed", "user_id": user_id})

    @staticmethod
    def _safe_error(exc: Exception) -> str:
        if isinstance(exc, ExtractionError):
            return str(exc)[:500]
        if isinstance(exc, ConfigurationError):
            return f"Processing needs a backend setting: {exc.message}"[:500]
        if isinstance(exc, (AIProviderError, ProviderError, ServiceUnavailableError)):
            return (str(exc) or "A processing dependency failed.")[:500]
        return "The document could not be processed. Check the file and try again."

    async def _run(self, job: dict, user_id: str, document_id: str) -> None:
        document = await self.store.get_document(user_id, document_id)
        page_count_known: int | None = None
        await self._progress(job, "downloading", 10)
        data = await self.storage.download(document["storage_path"])
        file_type = document["file_type"]
        await self._progress(job, "extracting", 25)
        extracted = extract_document(data, file_type)
        page_count_known = extracted.page_count

        ocr_used = False
        if self.settings.OCR_ENABLED:
            for page in extracted.pages:
                if not page.needs_ocr:
                    continue
                ocr_text = await self._ocr_page(page, document_id)
                if ocr_text:
                    page.text = ocr_text
                    ocr_used = True
                page.image_png = None

        readable_pages = [(page.page_number, page.text) for page in extracted.pages if page.text.strip()]
        total_chars = sum(len(text) for _, text in readable_pages)
        if total_chars < 20:
            raise ExtractionError(
                "No readable text was found in this document. Scanned pages need OCR, and OCR found no text."
            )
        await self._progress(job, "structuring", 40)
        outline = await self._build_outline(extracted, document.get("title") or "Study document", extracted.pages)
        chapter_start_pages = {c.start_page for c in outline if c.start_page}
        chunks = chunk_pages(
            readable_pages,
            target_tokens=self.settings.CHUNK_TARGET_TOKENS,
            overlap_tokens=self.settings.CHUNK_OVERLAP_TOKENS,
            chapter_start_pages=chapter_start_pages,
        )
        if not chunks:
            raise ExtractionError("No readable text chunks could be created from this document.")
        # Attach chapter index to chunks based on start pages.
        for chunk in chunks:
            chapter_idx = 0
            for chapter in outline:
                if chapter.start_page and chunk.page_number >= chapter.start_page:
                    chapter_idx = chapter.chapter_index
            chunk.chapter_index = chapter_idx

        await self._progress(job, "embedding", 55)
        vectors, embedding_provider, embedding_model = await self.ai.embed_texts(
            feature="embedding", texts=[chunk.content for chunk in chunks]
        )
        await self._progress(job, "saving_knowledge", 75)
        chapter_payloads = [
            {
                "chapter_index": chapter.chapter_index,
                "title": chapter.title,
                "start_page": chapter.start_page,
                "end_page": chapter.end_page,
                "summary": chapter.summary or None,
            }
            for chapter in outline
        ]
        topic_payloads = []
        used_slugs: set[str] = set()
        for index, topic in enumerate(t for c in outline for t in c.topics):
            base_slug = slugify(topic.name, f"topic-{index}")
            slug = base_slug
            suffix = 2
            while slug in used_slugs:
                slug = f"{base_slug[:70]}-{suffix}"
                suffix += 1
            used_slugs.add(slug)
            topic_payloads.append({
                "chapter_index": topic.chapter_index,
                "name": topic.name,
                "slug": slug,
                "description": topic.description or None,
                "start_page": topic.start_page,
                "end_page": topic.end_page,
            })
        chunk_payloads = [
            {
                "chunk_index": chunk.chunk_index,
                "page_number": chunk.page_number,
                "page_end": chunk.page_end,
                "content": chunk.content,
                "token_count": chunk.token_count,
                "metadata": {"chapter_index": chunk.chapter_index},
                "embedding": vectors[chunk.chunk_index],
            }
            for chunk in chunks
        ]
        await self.store.replace_document_knowledge(
            user_id, document_id, str(document["subject_id"]),
            chapters=chapter_payloads, topics=topic_payloads, chunks=chunk_payloads,
        )

        await self._progress(job, "summarizing", 88)
        summary = await self._summarize(document, chunks)
        citations = [
            c.model_dump() for c in summary.citations if 1 <= c.page_number <= page_count_known
        ]
        summary_payload = {
            "summary_markdown": summary.summary_markdown,
            "key_takeaways": summary.key_takeaways,
            "citations": citations,
        }
        await self.store.upsert_insight(user_id, document_id, "summary", "full", summary_payload)
        await self.store.update_document_fields(
            user_id,
            document_id,
            {
                "page_count": page_count_known,
                "ocr_used": ocr_used,
                "embedding_provider": embedding_provider,
                "embedding_model": embedding_model,
                "summary_markdown": summary.summary_markdown,
                "error_message": None,
            },
        )

    async def _ocr_page(self, page, document_id: str) -> str:
        try:
            import io

            import pytesseract  # type: ignore
            from PIL import Image  # type: ignore

            if page.image_png:
                text = pytesseract.image_to_string(Image.open(io.BytesIO(page.image_png)))
                if text.strip():
                    return text.strip()
        except (ImportError, OSError, RuntimeError, ValueError):
            pass
        if not page.image_png:
            return ""
        try:
            return await self.ai.vision_ocr(feature="document_intel", image_png=page.image_png,
                                            page_number=page.page_number)
        except (ConfigurationError, AIProviderError):
            return ""

    async def _build_outline(self, extracted, document_title: str, pages) -> list[OutlineChapter]:
        fallback = heuristic_outline(extracted, document_title)
        excerpts = [(p.page_number, p.text) for p in pages if p.text.strip()]
        try:
            result = await self.ai.generate_structured(
                feature="document_intel",
                schema=OutlineOutput,
                system=BASE_SYSTEM,
                user=(
                    f"Document title: {document_title}\n"
                    "Create a chapter outline with topics. Use only the supplied page text and real page numbers.\n"
                    f"{format_outline(excerpts)}"
                ),
                temperature=0.1,
            )
        except (AIProviderError, ConfigurationError):
            return fallback
        count = max(1, extracted.page_count)
        chapters: list[OutlineChapter] = []
        for item in result.data.chapters:
            start = item.start_page if item.start_page and item.start_page <= count else 1
            end = item.end_page if item.end_page and start <= item.end_page <= count else count
            chapters.append(
                OutlineChapter(
                    chapter_index=len(chapters),
                    title=item.title,
                    start_page=start,
                    end_page=end,
                    summary=item.summary,
                    topics=[
                        OutlineTopic(
                            name=topic.name,
                            description=topic.description,
                            start_page=(topic.start_page if topic.start_page and topic.start_page <= count else start),
                            end_page=(topic.end_page if topic.end_page and topic.end_page <= count else end),
                            chapter_index=len(chapters),
                        )
                        for topic in item.topics
                    ],
                )
            )
        if not chapters:
            return fallback
        chapters.sort(key=lambda c: c.start_page or 1)
        for index, chapter in enumerate(chapters):
            chapter.chapter_index = index
            if not chapter.topics:
                chapter.topics = [OutlineTopic(name=chapter.title, start_page=chapter.start_page,
                                               end_page=chapter.end_page, chapter_index=index)]
            else:
                for topic in chapter.topics:
                    topic.chapter_index = index
        return chapters

    async def _summarize(self, document: dict, chunks) -> SummaryOutput:
        sources = [
            {
                "chunk_id": "",
                "page_number": chunk.page_number,
                "content": chunk.content,
            }
            for chunk in chunks
        ]
        result = await self.ai.generate_structured(
            feature="document_intel",
            schema=SummaryOutput,
            system=BASE_SYSTEM,
            user=(
                f"Summarize the document '{document.get('title', '')}'. Write clear Markdown, list key takeaways, "
                "and cite only pages supplied below.\n"
                f"{format_sources(sources)}"
            ),
            temperature=0.2,
        )
        return result.data
