from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.api.deps import get_current_user, get_store
from app.core.exceptions import BadRequestError
from app.core.security import AuthenticatedUser
from app.services import revision as revision_service

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/overview")
async def overview(subject_id: str | None = Query(default=None),
                   user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    return await store.analytics_overview(user.id, subject_id=subject_id)


@router.get("/topics")
async def topics(subject_id: str | None = Query(default=None),
                 user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    rows = await store.mastery_details(user.id, subject_id=subject_id)
    from app.services.algorithms import recommended_action

    items = [
        {**row, "recommended_action": recommended_action(row.get("weakness_level", "moderate"))}
        for row in rows
    ]
    return {"items": items}


@router.get("/trends")
async def trends(window: str = Query(default="30d"),
                 subject_id: str | None = Query(default=None),
                 user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    days = {"7d": 7, "30d": 30, "90d": 90}.get(window)
    if not days:
        raise BadRequestError("window must be 7d, 30d or 90d.")
    return {"window": window, "points": await store.analytics_trends(user.id, days=days, subject_id=subject_id)}


@router.get("/weak-topics")
async def weak_topics(subject_id: str | None = Query(default=None),
                      severity: str = Query(default="all"),
                      user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store)):
    if severity not in ("all", "critical", "moderate"):
        raise BadRequestError("severity must be all, critical or moderate.")
    items = await revision_service.weak_topics(store, user.id, subject_id=subject_id, severity=severity)
    return {"items": items}
