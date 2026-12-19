from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from app.api.deps import get_current_user, get_storage, get_store
from app.core.security import AuthenticatedUser
from app.schemas.api import SubjectCreate, SubjectUpdate
from app.services.storage import SupabaseStorage

router = APIRouter(prefix="/subjects", tags=["subjects"])


@router.get("")
async def list_subjects(user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    items = await store.list_subjects(user.id)
    return {"items": items, "total": len(items)}


@router.post("", status_code=201)
async def create_subject(payload: SubjectCreate, user: AuthenticatedUser = Depends(get_current_user),
                         store=Depends(get_store)):
    data = payload.model_dump()
    if data.get("target_exam_date") is not None:
        data["target_exam_date"] = data["target_exam_date"].isoformat()
    return await store.create_subject(user.id, data)


@router.get("/{subject_id}")
async def get_subject(subject_id: str, user: AuthenticatedUser = Depends(get_current_user),
                      store=Depends(get_store)):
    return await store.get_subject(user.id, subject_id)


@router.patch("/{subject_id}")
async def update_subject(subject_id: str, payload: SubjectUpdate,
                         user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    data = payload.model_dump(exclude_unset=True)
    if data.get("target_exam_date") is not None:
        data["target_exam_date"] = data["target_exam_date"].isoformat()
    return await store.update_subject(user.id, subject_id, data)


@router.delete("/{subject_id}", status_code=204)
async def delete_subject(subject_id: str, user: AuthenticatedUser = Depends(get_current_user),
                         store=Depends(get_store), storage: SupabaseStorage = Depends(get_storage)):
    paths = await store.get_subject_storage_paths(user.id, subject_id)
    deleted = await store.delete_subject(user.id, subject_id)
    if deleted:
        for path in paths:
            await storage.delete(path)
    return Response(status_code=204)
