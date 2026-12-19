from __future__ import annotations

from typing import Any

from app.core.exceptions import (
    AIProviderError,
    BadRequestError,
    ConflictError,
    NotFoundError,
)
from app.services.ai.orchestrator import AIOrchestrator
from app.services.ai.prompts import BASE_SYSTEM, format_sources
from app.services.ai.schemas import (
    AskOutput,
    ChapterSummariesOutput,
    CompareOutput,
    ConceptMapOutput,
    ExamPrepOutput,
    ExplainPassageOutput,
    FlashcardsOutput,
    FormulasOutput,
    GlossaryOutput,
    KeywordsOutput,
    KnowledgeGapsOutput,
    StudyGuideOutput,
    SummaryOutput,
    TablesOutput,
)

TOOL_TYPES = {
    "summary": "summary",
    "chapter-summary": "chapter_summary",
    "keywords": "keywords",
    "glossary": "glossary",
    "formulas": "formulas",
    "tables": "tables",
    "concept-map": "concept_map",
    "knowledge-gaps": "knowledge_gaps",
    "exam-prep": "exam_prep",
}


async def ensure_ready(store: Any, user_id: str, document_id: str) -> dict[str, Any]:
    document = await store.get_document(user_id, document_id)
    if document["processing_status"] != "completed":
        raise ConflictError(
            "This document is not ready yet. Wait for processing to complete.",
            code="DOCUMENT_NOT_READY",
        )
    if await store.get_chunk_count(user_id, document_id) == 0:
        raise ConflictError("This document has no processed text chunks yet.", code="DOCUMENT_NOT_READY")
    return document


def _sources(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {"chunk_id": c["id"], "page_number": c["page_number"], "content": c["content"]}
        for c in chunks
    ]


def _valid_pages(chunks: list[dict[str, Any]]) -> set[int]:
    pages: set[int] = set()
    for chunk in chunks:
        start = int(chunk.get("page_number") or 1)
        end = int(chunk.get("page_end") or start)
        pages.update(range(start, end + 1))
    return pages


def _chunk_id(chunk: dict[str, Any]) -> str | None:
    value = chunk.get("id") or chunk.get("chunk_id")
    return str(value) if value else None


def clean_citations(citations: list[Any], chunks: list[dict[str, Any]], limit: int = 8) -> list[dict[str, Any]]:
    """Keep only citations that point to a real retrieved chunk and/or real page."""
    valid_ids = {cid for c in chunks if (cid := _chunk_id(c))}
    valid_pages = _valid_pages(chunks)
    cleaned: list[dict[str, Any]] = []
    seen: set[tuple] = set()
    for citation in citations:
        data = citation.model_dump() if hasattr(citation, "model_dump") else dict(citation)
        chunk_id = data.get("chunk_id")
        page = data.get("page_number")
        if chunk_id and str(chunk_id) not in valid_ids:
            chunk_id = None
        if page not in valid_pages:
            if chunk_id:
                matching = next((c for c in chunks if _chunk_id(c) == str(chunk_id)), None)
                if matching:
                    page = matching["page_number"]
            else:
                continue
        if not chunk_id and page not in valid_pages:
            continue
        key = (str(chunk_id), page)
        if key in seen:
            continue
        seen.add(key)
        entry: dict[str, Any] = {"page_number": int(page), "chunk_id": chunk_id}
        for extra in ("excerpt", "quote"):
            if data.get(extra):
                entry[extra] = data[extra]
        cleaned.append(entry)
        if len(cleaned) >= limit:
            break
    return cleaned


async def _cached(store: Any, user_id: str, document_id: str, insight_type: str, scope_key: str) -> dict[str, Any] | None:
    row = await store.get_insight(user_id, document_id, insight_type, scope_key)
    if not row:
        return None
    payload = row.get("payload") or {}
    return {
        **payload,
        "insight_type": insight_type,
        "scope_key": scope_key,
        "generated_at": row.get("generated_at") or row.get("updated_at"),
        "ai_provider": row.get("ai_provider"),
        "ai_model": row.get("ai_model"),
    }


async def generate_document_tool(
    store: Any,
    ai: AIOrchestrator,
    user_id: str,
    document_id: str,
    tool: str,
    *,
    regenerate: bool = False,
    count: int = 8,
    summary_format: str = "medium",
    scope_type: str = "full",
    scope_id: str | None = None,
) -> dict[str, Any]:
    document = await ensure_ready(store, user_id, document_id)
    title = document.get("title") or "the document"
    if tool == "flashcards":
        return await generate_flashcards(store, ai, user_id, document_id, count=count)
    if tool == "study-guide":
        if not regenerate:
            existing = await store.get_study_guide(user_id, document_id)
            if existing:
                return {**existing, "cached": True}
        return await generate_study_guide(store, ai, user_id, document_id)
    if tool not in TOOL_TYPES:
        raise BadRequestError("Unknown document-intelligence tool.")
    insight_type = TOOL_TYPES[tool]
    if scope_type not in ("full", "chapter", "topic"):
        raise BadRequestError("scope_type must be full, chapter or topic.")
    if scope_type != "full" and (tool not in ("summary", "chapter-summary") or not scope_id):
        raise BadRequestError("Choose a chapter or topic for a scoped summary.")
    if tool == "summary" and summary_format not in ("short", "medium", "detailed"):
        raise BadRequestError("summary_format must be short, medium or detailed.")
    scope = (
        ("full" if summary_format == "medium" and scope_type == "full" else f"{summary_format}:{scope_type}:{scope_id or 'all'}")
        if tool == "summary"
        else f"{scope_type}:{scope_id or 'all'}" if tool == "chapter-summary" else "full"
    )
    if not regenerate:
        cached = await _cached(store, user_id, document_id, insight_type, scope)
        if cached:
            return {**cached, "cached": True}

    chunks = await store.list_document_chunks(user_id, document_id)
    if scope_type == "chapter":
        chapters = await store.get_chapters(user_id, document_id)
        if not any(str(chapter["id"]) == str(scope_id) for chapter in chapters):
            raise BadRequestError("The selected chapter does not belong to this document.")
        chunks = [chunk for chunk in chunks if str(chunk.get("chapter_id")) == str(scope_id)]
    elif scope_type == "topic":
        topics = await store.get_topics_for_document(user_id, document_id)
        if not any(str(topic["id"]) == str(scope_id) for topic in topics):
            raise BadRequestError("The selected topic does not belong to this document.")
        chunks = [chunk for chunk in chunks if str(chunk.get("topic_id")) == str(scope_id)]
    if not chunks:
        raise ConflictError("This document has no processed text chunks yet.", code="DOCUMENT_NOT_READY")
    sources_text = format_sources(_sources(chunks))

    if tool == "summary":
        length = {
            "short": "Use one concise paragraph and at most five takeaways.",
            "medium": "Use a compact set of sections and five to eight takeaways.",
            "detailed": "Give a comprehensive structured explanation, preserving important distinctions and up to twelve takeaways.",
        }[summary_format]
        result = await ai.generate_structured(
            feature="document_intel", schema=SummaryOutput, system=BASE_SYSTEM,
            user=(f"Create a {summary_format} summary of '{title}' in Markdown. {length} "
                  f"Include key takeaways and cite only real pages.\n{sources_text}"),
        )
        payload = result.data.model_dump()
        payload["citations"] = clean_citations(result.data.citations, chunks, limit=12)
    elif tool == "chapter-summary":
        chapters = await store.get_chapters(user_id, document_id)
        outline = "\n".join(
            f"- {c['title']} (pages {c.get('start_page') or '?'}-{c.get('end_page') or '?'})" for c in chapters
        ) or "- Full document"
        result = await ai.generate_structured(
            feature="document_intel", schema=ChapterSummariesOutput, system=BASE_SYSTEM,
            user=(
                f"Summarize '{title}' chapter by chapter. Base each chapter only on the supplied pages. "
                f"Use these chapter titles and page ranges when possible:\n{outline}\n\n{sources_text}"
            ),
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        for chapter in payload.get("chapters", []):
            if chapter.get("page_start") not in valid_pages:
                chapter["page_start"] = chunks[0]["page_number"]
            if chapter.get("page_end") not in valid_pages:
                chapter["page_end"] = chunks[-1].get("page_end") or chunks[-1]["page_number"]
            chapter["page_end"] = max(chapter["page_end"], chapter["page_start"])
    elif tool == "keywords":
        result = await ai.generate_structured(
            feature="document_intel", schema=KeywordsOutput, system=BASE_SYSTEM,
            user=f"Extract the most important keywords and concepts from '{title}'. Cite only supplied pages.\n{sources_text}",
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        for item in [*payload.get("keywords", []), *payload.get("concepts", [])]:
            item["pages"] = sorted({p for p in item.get("pages", []) if p in valid_pages})[:12]
    elif tool == "glossary":
        result = await ai.generate_structured(
            feature="document_intel", schema=GlossaryOutput, system=BASE_SYSTEM,
            user=f"Build a smart glossary for '{title}'. Explain each term as used in the document.\n{sources_text}",
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        for item in payload.get("terms", []):
            item["pages"] = sorted({p for p in item.get("pages", []) if p in valid_pages})[:12]
    elif tool == "formulas":
        result = await ai.generate_structured(
            feature="document_intel", schema=FormulasOutput, system=BASE_SYSTEM,
            user=f"Extract formulas and equations that actually appear in '{title}'. Do not invent formulas.\n{sources_text}",
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        for item in payload.get("formulas", []):
            item["pages"] = sorted({p for p in item.get("pages", []) if p in valid_pages})[:12]
    elif tool == "tables":
        result = await ai.generate_structured(
            feature="document_intel", schema=TablesOutput, system=BASE_SYSTEM,
            user=f"Extract important comparison tables that appear in '{title}'. Keep cell text faithful to the source.\n{sources_text}",
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        for item in payload.get("tables", []):
            item["pages"] = sorted({p for p in item.get("pages", []) if p in valid_pages})[:12]
    elif tool == "concept-map":
        result = await ai.generate_structured(
            feature="document_intel", schema=ConceptMapOutput, system=BASE_SYSTEM,
            user=f"Create a concept map for '{title}'. Edges must connect existing node ids with a relation.\n{sources_text}",
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        nodes = payload.get("nodes", [])
        node_ids = {node["id"] for node in nodes}
        for node in nodes:
            node["pages"] = sorted({p for p in node.get("pages", []) if p in valid_pages})[:10]
        payload["edges"] = [
            edge for edge in payload.get("edges", []) if edge.get("source") in node_ids and edge.get("target") in node_ids
        ]
    elif tool == "knowledge-gaps":
        topics = await store.get_topics_for_document(user_id, document_id)
        mastery = await store.mastery_details(user_id)
        mastery_rows = [m for m in mastery if m.get("topic_id") in {t["id"] for t in topics}]
        coverage = "\n".join(
            f"- {m['topic_name']}: mastery {float(m['mastery_score']):.0f}, attempts {m['attempts_count']}, weakness {m['weakness_level']}"
            for m in mastery_rows
        ) or "No quiz attempts exist yet. Do not claim measured performance weakness."
        result = await ai.generate_structured(
            feature="document_intel", schema=KnowledgeGapsOutput, system=BASE_SYSTEM,
            user=(
                f"Identify knowledge gaps in '{title}' using ONLY the document coverage below. "
                "Evidence must quote or point to real pages or to the measured coverage data. "
                "Never invent quiz scores.\n"
                f"Measured topic mastery:\n{coverage}\n\nDocument sources:\n{sources_text}"
            ),
        )
        payload = result.data.model_dump()
        valid_pages = _valid_pages(chunks)
        for gap in payload.get("gaps", []):
            gap["pages"] = sorted({p for p in gap.get("pages", []) if p in valid_pages})[:10]
    elif tool == "exam-prep":
        result = await ai.generate_structured(
            feature="document_intel", schema=ExamPrepOutput, system=BASE_SYSTEM,
            user=(
                f"Build an exam-preparation pack for '{title}' from the supplied source only. "
                "List important concepts, concise revision notes, and practice prompts. Do not predict "
                "real exam questions. Cite only supplied source pages.\n" + sources_text
            ),
        )
        payload = result.data.model_dump()
        payload["citations"] = clean_citations(result.data.citations, chunks, limit=16)
    else:  # pragma: no cover
        raise BadRequestError("Unknown tool.")
    saved = await store.upsert_insight(
        user_id, document_id, insight_type, scope, payload,
        ai_provider=result.provider, ai_model=result.model,
    )
    return {
        **payload,
        "insight_type": insight_type,
        "scope_key": scope,
        "generated_at": saved.get("updated_at"),
        "ai_provider": result.provider,
        "ai_model": result.model,
        "cached": False,
    }


async def generate_study_guide(store: Any, ai: AIOrchestrator, user_id: str, document_id: str) -> dict[str, Any]:
    document = await store.get_document(user_id, document_id)
    chunks = await store.list_document_chunks(user_id, document_id)
    result = await ai.generate_structured(
        feature="learning_studio", schema=StudyGuideOutput, system=BASE_SYSTEM,
        user=(
            f"Create an editable study guide for '{document.get('title', '')}'. "
            "Use headings, definitions, examples from the source, key points and review questions.\n"
            f"{format_sources(_sources(chunks))}"
        ),
    )
    guide = result.data
    valid_pages = _valid_pages(chunks)
    sections = []
    markdown_parts = [f"# {guide.title}"]
    for section in guide.sections:
        pages = sorted({p for p in section.pages if p in valid_pages})[:12]
        sections.append({
            "heading": section.heading,
            "content_markdown": section.content_markdown,
            "key_points": section.key_points,
            "pages": pages,
        })
        markdown_parts.append(f"## {section.heading}\n\n{section.content_markdown}")
        if section.key_points:
            markdown_parts.append("\n".join(f"- {point}" for point in section.key_points))
    if guide.review_questions:
        markdown_parts.append("## Review questions\n\n" + "\n".join(f"- {q}" for q in guide.review_questions))
    content_markdown = "\n\n".join(markdown_parts).strip()
    citations = [
        {"page_number": page} for section in sections for page in section.get("pages", [])
    ][:12]
    saved = await store.put_study_guide(
        user_id, document_id,
        {
            "title": guide.title,
            "content_markdown": content_markdown,
            "structured_sections": sections,
            "source_citations": citations,
            "ai_provider": result.provider,
            "ai_model": result.model,
        },
    )
    return {**saved, "review_questions": guide.review_questions, "cached": False}


async def generate_flashcards(store: Any, ai: AIOrchestrator, user_id: str, document_id: str,
                              *, count: int = 8) -> dict[str, Any]:
    document = await store.get_document(user_id, document_id)
    chunks = await store.list_document_chunks(user_id, document_id)
    result = await ai.generate_structured(
        feature="learning_studio", schema=FlashcardsOutput, system=BASE_SYSTEM,
        user=(
            f"Create {count} active-recall flashcards from '{document.get('title', '')}'. "
            "One fact per card. Use only the supplied source and real page numbers.\n"
            f"{format_sources(_sources(chunks))}"
        ),
    )
    valid_pages = _valid_pages(chunks)
    cards = []
    for card in result.data.cards[:count]:
        page = card.page_number if card.page_number in valid_pages else None
        cards.append({"front": card.front, "back": card.back, "page_number": page})
    created = await store.bulk_create_flashcards(user_id, document_id, cards)
    return {
        "cards": created,
        "ai_provider": result.provider,
        "ai_model": result.model,
        "insight_type": "flashcards",
        "generated_at": created[0]["created_at"] if created else None,
        "cached": False,
    }


async def ask_document(store: Any, ai: AIOrchestrator, user_id: str, document_id: str,
                       question: str, top_k: int = 6) -> dict[str, Any]:
    await ensure_ready(store, user_id, document_id)
    vector = await ai.embed_query(feature="document_intel", text=question)
    chunks = await store.retrieve_chunks(
        user_id, vector, document_id=document_id, match_count=top_k, threshold=0.1,
    )
    if not chunks:
        return {
            "answer_markdown": (
                "This document does not contain enough information to answer that question. "
                "Try asking about a topic that appears in the document."
            ),
            "sufficient_information": False,
            "citations": [],
            "ai_provider": None,
            "ai_model": None,
        }
    sources_text = format_sources(chunks)
    result = await ai.generate_structured(
        feature="document_intel", schema=AskOutput, system=BASE_SYSTEM,
        user=(
            "Answer the learner's question using only the provided source chunks. "
            "If the chunks do not support an answer, set sufficient_information to false. "
            "Include citations with real chunk_id and page_number from the chunks.\n"
            f"Question: {question}\n\n{sources_text}"
        ),
    )
    output = result.data
    citations = clean_citations(output.citations, chunks, limit=6)
    if not output.sufficient_information or not citations:
        if not output.sufficient_information:
            return {
                "answer_markdown": (
                    "This document does not contain enough information to answer that question. "
                    f"{output.answer_markdown}"
                ).strip(),
                "sufficient_information": False,
                "citations": [],
                "ai_provider": result.provider,
                "ai_model": result.model,
            }
        return {
            "answer_markdown": output.answer_markdown,
            "sufficient_information": True,
            "citations": [],
            "ai_provider": result.provider,
            "ai_model": result.model,
        }
    return {
        "answer_markdown": output.answer_markdown,
        "sufficient_information": True,
        "citations": citations,
        "ai_provider": result.provider,
        "ai_model": result.model,
    }


async def explain_passage(store: Any, ai: AIOrchestrator, user_id: str, document_id: str,
                          passage: str, style: str = "simpler") -> dict[str, Any]:
    await ensure_ready(store, user_id, document_id)
    vector = await ai.embed_query(feature="learning_studio", text=passage)
    chunks = await store.retrieve_chunks(user_id, vector, document_id=document_id, match_count=5, threshold=0.05)
    style_instructions = {
        "simpler": "Explain it in simpler words with a short everyday analogy.",
        "example": "Explain it with a worked, concrete example grounded in the source.",
        "exam": "Explain it as a concise exam-focused answer with key points to write.",
        "deeper": "Explain it in more depth, including how the ideas connect.",
    }[style]
    sources_text = format_sources(chunks) if chunks else "(no matching source chunks were found)"
    result = await ai.generate_structured(
        feature="learning_studio", schema=ExplainPassageOutput, system=BASE_SYSTEM,
        user=(
            f"{style_instructions}\n"
            "If matching source chunks exist, ground the explanation in them and cite only those pages. "
            "If no matching source chunks exist, state clearly that the explanation is not grounded in the document.\n"
            f"Passage:\n{passage}\n\n{sources_text}"
        ),
    )
    output = result.data
    citations = clean_citations(output.citations, chunks, limit=6) if chunks else []
    return {
        "explanation_markdown": output.explanation_markdown,
        "key_points": output.key_points,
        "citations": citations,
        "grounded_in_document": bool(chunks),
        "ai_provider": result.provider,
        "ai_model": result.model,
    }


async def compare_documents(store: Any, ai: AIOrchestrator, user_id: str, document_a_id: str,
                            document_b_id: str) -> dict[str, Any]:
    if document_a_id == document_b_id:
        raise BadRequestError("Choose two different documents to compare.")
    doc_a = await ensure_ready(store, user_id, document_a_id)
    doc_b = await ensure_ready(store, user_id, document_b_id)
    chunks_a = await store.list_document_chunks(user_id, document_a_id)
    chunks_b = await store.list_document_chunks(user_id, document_b_id)
    result = await ai.generate_structured(
        feature="document_intel", schema=CompareOutput, system=BASE_SYSTEM,
        user=(
            f"Compare document A ('{doc_a.get('title')}') and document B ('{doc_b.get('title')}'). "
            "Use only the supplied sources. List real similarities and differences.\n"
            f"DOCUMENT A:\n{format_sources(_sources(chunks_a), max_chars=12000)}\n\n"
            f"DOCUMENT B:\n{format_sources(_sources(chunks_b), max_chars=12000)}"
        ),
    )
    payload = result.data.model_dump()
    saved = await store.create_comparison(
        user_id, document_a_id, document_b_id, payload, result.provider, result.model
    )
    return {
        "id": saved["id"],
        "document_a": {"id": doc_a["id"], "title": doc_a["title"]},
        "document_b": {"id": doc_b["id"], "title": doc_b["title"]},
        **payload,
        "ai_provider": result.provider,
        "ai_model": result.model,
        "created_at": saved.get("created_at"),
    }


__all__ = [
    "AIProviderError",
    "BadRequestError",
    "NotFoundError",
    "ask_document",
    "clean_citations",
    "compare_documents",
    "ensure_ready",
    "explain_passage",
    "generate_document_tool",
    "generate_flashcards",
    "generate_study_guide",
]
