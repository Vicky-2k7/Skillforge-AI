from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from app.api.deps import get_ai, get_current_user, get_store, require_rate_limit
from app.core.config import Settings
from app.core.exceptions import BadRequestError, NotFoundError
from app.core.security import AuthenticatedUser
from app.schemas.api import (
    AskRequest,
    CompareRequest,
    ExplainPassageRequest,
    FlashcardCreate,
    FlashcardGenerateRequest,
    FlashcardUpdate,
    InsightGenerateRequest,
    StudyGuideUpdate,
)
from app.services import intelligence as intel
from app.services.ai.orchestrator import AIOrchestrator

router = APIRouter(tags=["intelligence"])

AI_TOOLS = {
    "summary", "chapter-summary", "keywords", "glossary", "formulas", "tables",
    "concept-map", "knowledge-gaps", "study-guide", "flashcards", "exam-prep",
}


@router.get("/documents/{document_id}/intelligence")
async def list_document_intelligence(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                                     store=Depends(get_store)):
    document = await store.get_document(user.id, document_id)
    insights = await store.list_insights(user.id, document_id)
    study_guide = await store.get_study_guide(user.id, document_id)
    cards = await store.list_flashcards(user.id, document_id)
    chapters = await store.get_chapters(user.id, document_id)
    topics = await store.get_topics_for_document(user.id, document_id)
    chunk_count = await store.get_chunk_count(user.id, document_id)
    return {
        "document": document,
        "insights": insights,
        "study_guide": study_guide,
        "flashcard_count": len(cards),
        "chapter_count": len(chapters),
        "topic_count": len(topics),
        "chunk_count": chunk_count,
    }


@router.post("/documents/{document_id}/intelligence/{tool}")
async def generate_document_intelligence(
    document_id: str,
    tool: str,
    payload: InsightGenerateRequest | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    store=Depends(get_store),
    ai: AIOrchestrator = Depends(get_ai),
    _limit=Depends(require_rate_limit("ai", per_minute=12)),
):
    if tool not in AI_TOOLS:
        raise BadRequestError("Unknown document-intelligence tool.")
    options = payload or InsightGenerateRequest()
    return await intel.generate_document_tool(
        store, ai, user.id, document_id, tool, regenerate=options.regenerate, count=options.count,
        summary_format=options.summary_format, scope_type=options.scope_type, scope_id=options.scope_id,
    )


@router.post("/documents/{document_id}/ask")
async def ask_your_pdf(document_id: str, payload: AskRequest,
                       user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store),
                       ai: AIOrchestrator = Depends(get_ai),
                       _limit=Depends(require_rate_limit("ai", per_minute=12))):
    return await intel.ask_document(store, ai, user.id, document_id, payload.question.strip(), payload.top_k)


@router.post("/documents/{document_id}/explain-passage")
async def explain_passage(document_id: str, payload: ExplainPassageRequest,
                          user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store),
                          ai: AIOrchestrator = Depends(get_ai),
                          _limit=Depends(require_rate_limit("ai", per_minute=12))):
    return await intel.explain_passage(store, ai, user.id, document_id, payload.passage, payload.style)


@router.post("/documents/{document_id}/compare")
async def compare_documents(document_id: str, payload: CompareRequest,
                            user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store),
                            ai: AIOrchestrator = Depends(get_ai),
                            _limit=Depends(require_rate_limit("ai", per_minute=12))):
    return await intel.compare_documents(store, ai, user.id, document_id, payload.document_b_id)


# ------------------------------------------------------------------ study guide
@router.get("/documents/{document_id}/study-guide")
async def get_study_guide(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                          store=Depends(get_store)):
    guide = await store.get_study_guide(user.id, document_id)
    if not guide:
        raise NotFoundError("No study guide has been generated for this document yet.")
    return guide


@router.put("/documents/{document_id}/study-guide")
async def save_study_guide(document_id: str, payload: StudyGuideUpdate,
                           user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    await store.get_document(user.id, document_id)
    return await store.put_study_guide(
        user.id, document_id,
        {
            "title": payload.title,
            "content_markdown": payload.content_markdown,
            "structured_sections": payload.structured_sections,
            "source_citations": [],
            "ai_provider": None,
            "ai_model": None,
        },
    )


# ------------------------------------------------------------------ flashcards
@router.get("/documents/{document_id}/flashcards")
async def list_flashcards(document_id: str, user: AuthenticatedUser = Depends(get_current_user),
                          store=Depends(get_store)):
    await store.get_document(user.id, document_id)
    return {"items": await store.list_flashcards(user.id, document_id)}


@router.post("/documents/{document_id}/flashcards", status_code=201)
async def create_flashcard(document_id: str, payload: FlashcardCreate,
                           user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    await store.get_document(user.id, document_id)
    return await store.create_flashcard(
        user.id, document_id, payload.front.strip(), payload.back.strip(), source_page=payload.source_page
    )


@router.post("/documents/{document_id}/flashcards/generate")
async def generate_flashcards_route(document_id: str, payload: FlashcardGenerateRequest | None = None,
                                    user: AuthenticatedUser = Depends(get_current_user),
                                    store=Depends(get_store), ai: AIOrchestrator = Depends(get_ai),
                                    _limit=Depends(require_rate_limit("ai", per_minute=12))):
    count = (payload or FlashcardGenerateRequest()).count
    return await intel.generate_flashcards(store, ai, user.id, document_id, count=count)


@router.patch("/flashcards/{card_id}")
async def update_flashcard(card_id: str, payload: FlashcardUpdate,
                           user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    return await store.update_flashcard(user.id, card_id, payload.front.strip(), payload.back.strip())


@router.delete("/flashcards/{card_id}", status_code=204)
async def delete_flashcard(card_id: str, user: AuthenticatedUser = Depends(get_current_user),
                           store=Depends(get_store)):
    deleted = await store.delete_flashcard(user.id, card_id)
    if not deleted:
        raise NotFoundError("Flashcard not found.")
    return Response(status_code=204)


__all__ = ["Settings", "router"]
