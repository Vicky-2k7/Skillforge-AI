from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import get_current_user, get_store
from app.core.security import AuthenticatedUser
from app.schemas.api import (
    RevisionCompleteRequest,
    RevisionCreateRequest,
    RevisionRescheduleRequest,
)
from app.services import revision as revision_service

router = APIRouter(prefix="/revision", tags=["revision"])


@router.post("", status_code=201)
async def create_revision(payload: RevisionCreateRequest,
                          user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    return await revision_service.create_task(store, user.id, payload.model_dump())


@router.get("/upcoming")
async def upcoming_revision(subject_id: str | None = Query(default=None),
                            include_completed: bool = Query(default=True),
                            user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    return await revision_service.upcoming(
        store, user.id, subject_id=subject_id, include_completed=include_completed
    )


@router.post("/{task_id}/complete")
async def complete_revision(task_id: str, payload: RevisionCompleteRequest,
                            user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    return await revision_service.complete_task(store, user.id, task_id, payload.recall_quality, payload.notes)


@router.patch("/{task_id}/reschedule")
async def reschedule_revision(task_id: str, payload: RevisionRescheduleRequest,
                              user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    return await revision_service.reschedule_task(store, user.id, task_id, payload.model_dump())


@router.delete("/{task_id}", status_code=204)
async def delete_revision(task_id: str, user: AuthenticatedUser = Depends(get_current_user),
                          store=Depends(get_store)):
    await revision_service.delete_task(store, user.id, task_id)
    return Response(status_code=204)
