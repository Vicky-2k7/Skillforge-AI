from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_ai, get_current_user, get_store, require_rate_limit
from app.core.security import AuthenticatedUser
from app.schemas.api import QuizGenerateRequest, QuizSubmitRequest
from app.services import quizzes as quiz_service
from app.services.ai.orchestrator import AIOrchestrator

router = APIRouter(prefix="/quizzes", tags=["quizzes"])


@router.post("/generate", status_code=201)
async def generate_quiz(payload: QuizGenerateRequest, user: AuthenticatedUser = Depends(get_current_user),
                        store=Depends(get_store), ai: AIOrchestrator = Depends(get_ai),
                        _limit=Depends(require_rate_limit("ai", per_minute=12))):
    return await quiz_service.generate_quiz(store, ai, user.id, payload.model_dump())


@router.get("")
async def list_quizzes(subject_id: str | None = Query(default=None),
                       user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    items = await store.list_quiz_sets(user.id, subject_id=subject_id)
    return {"items": items, "total": len(items)}


@router.get("/attempts/{attempt_id}")
async def get_attempt(attempt_id: str, user: AuthenticatedUser = Depends(get_current_user),
                      store=Depends(get_store)):
    return await quiz_service.get_attempt_detail(store, user.id, attempt_id)


@router.post("/attempts/{attempt_id}/submit")
async def submit_attempt(attempt_id: str, payload: QuizSubmitRequest,
                         user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store),
                         ai: AIOrchestrator = Depends(get_ai),
                         _limit=Depends(require_rate_limit("ai", per_minute=12))):
    return await quiz_service.submit_attempt(store, ai, user.id, attempt_id, payload.model_dump())


@router.get("/{quiz_set_id}")
async def get_quiz(quiz_set_id: str, user: AuthenticatedUser = Depends(get_current_user),
                   store=Depends(get_store)):
    return await quiz_service.get_quiz_public(store, user.id, quiz_set_id)


@router.get("/{quiz_set_id}/attempts")
async def list_quiz_attempts(quiz_set_id: str, user: AuthenticatedUser = Depends(get_current_user),
                             store=Depends(get_store)):
    await store.get_quiz(user.id, quiz_set_id)
    attempts = await store.list_attempts(user.id, quiz_set_id=quiz_set_id)
    return {"items": attempts, "total": len(attempts)}


@router.post("/{quiz_set_id}/attempts", status_code=201)
async def start_attempt(quiz_set_id: str, user: AuthenticatedUser = Depends(get_current_user),
                        store=Depends(get_store)):
    return await quiz_service.start_attempt(store, user.id, quiz_set_id)
