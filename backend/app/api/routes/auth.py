from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import get_current_user, get_store, settings_dep
from app.core.config import Settings
from app.core.exceptions import NotFoundError
from app.core.security import AuthenticatedUser
from app.schemas.api import PreferencesUpdate, ProfileUpdate

router = APIRouter(prefix="/auth", tags=["auth"])


async def _me(store, user: AuthenticatedUser, settings: Settings) -> dict:
    profile = await store.get_profile(user.id)
    if not profile:
        raise NotFoundError("Profile not found for this account. The signup trigger may not be applied.")
    preferences = await store.get_preferences(user.id)
    if not preferences:
        raise NotFoundError("Learning preferences not found for this account.")
    tokens, cost = await store.quota_today(user.id)
    return {
        "profile": profile,
        "preferences": preferences,
        "quota": {
            "tokens_used_today": tokens,
            "daily_token_limit": settings.AI_DAILY_TOKEN_LIMIT_PER_USER,
            "estimated_cost_today_usd": cost,
            "daily_cost_limit_usd": settings.AI_DAILY_COST_LIMIT_USD_PER_USER,
        },
    }


@router.get("/me")
async def me(user: AuthenticatedUser = Depends(get_current_user), store=Depends(get_store),
             settings: Settings = Depends(settings_dep)):
    return await _me(store, user, settings)


@router.patch("/profile")
async def update_profile(payload: ProfileUpdate, user: AuthenticatedUser = Depends(get_current_user),
                         store=Depends(get_store), settings: Settings = Depends(settings_dep)):
    await store.update_profile(user.id, payload.model_dump(exclude_unset=True))
    return await _me(store, user, settings)


@router.patch("/preferences")
async def update_preferences(payload: PreferencesUpdate, user: AuthenticatedUser = Depends(get_current_user),
                             store=Depends(get_store), settings: Settings = Depends(settings_dep)):
    await store.update_preferences(user.id, payload.model_dump(exclude_unset=True))
    return await _me(store, user, settings)
