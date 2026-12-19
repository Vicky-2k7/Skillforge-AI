from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from app.api.deps import get_ai, get_current_user, get_store, require_rate_limit
from app.core.exceptions import AppError
from app.core.logging import get_logger
from app.core.security import AuthenticatedUser
from app.schemas.api import (
    TutorHintRequest,
    TutorMessageCreate,
    TutorSessionCreate,
    TutorSessionUpdate,
)
from app.services import tutor as tutor_service
from app.services.ai.orchestrator import AIOrchestrator

router = APIRouter(prefix="/tutor", tags=["tutor"])
log = get_logger(__name__)


@router.post("/sessions", status_code=201)
async def create_tutor_session(payload: TutorSessionCreate,
                               user: AuthenticatedUser = Depends(get_current_user),
                               store=Depends(get_store), ai: AIOrchestrator = Depends(get_ai),
                               _limit=Depends(require_rate_limit("ai", per_minute=12))):
    result = await tutor_service.create_session(store, ai, user.id, payload.model_dump())
    session = result.get("session")
    if not session:
        session = await store.get_tutor_session(user.id, result["id"])
    messages = await store.list_tutor_messages(user.id, session["id"])
    return {"session": session, "messages": messages}


@router.get("/sessions")
async def list_tutor_sessions(subject_id: str | None = Query(default=None),
                              status: str | None = Query(default=None),
                              user: AuthenticatedUser = Depends(get_current_user),
                              store=Depends(get_store)):
    items = await store.list_tutor_sessions(user.id, subject_id=subject_id, status=status)
    return {"items": items, "total": len(items)}


@router.get("/sessions/{session_id}")
async def get_tutor_session(session_id: str, user: AuthenticatedUser = Depends(get_current_user),
                            store=Depends(get_store)):
    session = await store.get_tutor_session(user.id, session_id)
    messages = await store.list_tutor_messages(user.id, session_id)
    return {"session": session, "messages": messages}


@router.post("/sessions/{session_id}/messages", status_code=201)
async def send_tutor_message(session_id: str, payload: TutorMessageCreate,
                             user: AuthenticatedUser = Depends(get_current_user),
                             store=Depends(get_store), ai: AIOrchestrator = Depends(get_ai),
                             _limit=Depends(require_rate_limit("ai", per_minute=12))):
    return await tutor_service.send_message(store, ai, user.id, session_id, payload.content.strip())


@router.post("/sessions/{session_id}/messages/stream")
async def stream_tutor_message(session_id: str, payload: TutorMessageCreate,
                               user: AuthenticatedUser = Depends(get_current_user),
                               store=Depends(get_store), ai: AIOrchestrator = Depends(get_ai),
                               _limit=Depends(require_rate_limit("ai", per_minute=12))):
    async def event_stream():
        try:
            async for event in tutor_service.stream_message(
                store, ai, user.id, session_id, payload.content.strip()
            ):
                yield f"event: {event['event']}\ndata: {json.dumps(event['data'], separators=(',', ':'))}\n\n"
        except asyncio.CancelledError:
            raise
        except AppError as exc:
            yield f"event: error\ndata: {json.dumps({'message': exc.message}, separators=(',', ':'))}\n\n"
        except Exception:
            log.exception("tutor_stream_failed", extra={"event": "tutor_stream_failed", "user_id": user.id})
            yield f"event: error\ndata: {json.dumps({'message': 'The tutor could not complete this response. Try again.'}, separators=(',', ':'))}\n\n"

    return StreamingResponse(
        event_stream(), media_type="text/event-stream",
        headers={"Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no"},
    )


@router.post("/sessions/{session_id}/hints", status_code=201)
async def request_tutor_hint(session_id: str, payload: TutorHintRequest | None = None,
                             user: AuthenticatedUser = Depends(get_current_user),
                             store=Depends(get_store), ai: AIOrchestrator = Depends(get_ai),
                             _limit=Depends(require_rate_limit("ai", per_minute=12))):
    options = payload or TutorHintRequest()
    return await tutor_service.request_hint(store, ai, user.id, session_id, options.target_hint_level)


@router.patch("/sessions/{session_id}")
async def update_tutor_session(session_id: str, payload: TutorSessionUpdate,
                               user: AuthenticatedUser = Depends(get_current_user),
                               store=Depends(get_store)):
    return await store.update_tutor_session(user.id, session_id, payload.model_dump(exclude_unset=True))
