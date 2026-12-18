from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

from app.core.exceptions import BadRequestError, NotFoundError
from app.services.algorithms import recommended_action, sm2_update


async def create_task(store: Any, user_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    topic = None
    subject_id = payload.get("subject_id")
    topic_id = payload.get("topic_id")
    if topic_id:
        topic = await store.get_topic(user_id, topic_id)
        subject_id = topic["subject_id"]
    elif subject_id:
        await store.get_subject(user_id, subject_id)
    title = (payload.get("title") or (topic["name"] if topic else "")).strip()
    if not title:
        raise BadRequestError("Enter a title for a general revision task, or choose a topic.")
    task = await store.create_revision_task(
        user_id,
        {
            "subject_id": subject_id,
            "topic_id": topic_id,
            "title": title[:200],
            "scheduled_for": payload["scheduled_for"].isoformat() if hasattr(payload["scheduled_for"], "isoformat") else str(payload["scheduled_for"]),
            "priority": payload.get("priority", 2),
            "notes": payload.get("notes"),
        },
    )
    return await store.get_revision_task(user_id, task["id"])


def _bucket(task: dict[str, Any], today: date) -> dict[str, Any]:
    scheduled = task.get("scheduled_for")
    if isinstance(scheduled, str):
        scheduled = date.fromisoformat(scheduled[:10])
    elif isinstance(scheduled, datetime):
        scheduled = scheduled.date()
    task["scheduled_for"] = scheduled.isoformat() if scheduled else task.get("scheduled_for")
    task["is_overdue"] = bool(task.get("status") == "pending" and scheduled and scheduled < today)
    return task


async def upcoming(store: Any, user_id: str, *, subject_id: str | None = None,
                   include_completed: bool = True) -> dict[str, list[dict[str, Any]]]:
    rows = await store.list_revision_tasks(user_id, subject_id=subject_id)
    today = datetime.now(UTC).date()
    buckets: dict[str, list[dict[str, Any]]] = {
        "overdue": [], "due_today": [], "upcoming": [], "completed": [],
    }
    for raw in rows:
        task = _bucket(dict(raw), today)
        scheduled = date.fromisoformat(task["scheduled_for"]) if task.get("scheduled_for") else today
        if task["status"] == "completed":
            if include_completed:
                buckets["completed"].append(task)
        elif task["status"] == "skipped":
            continue
        elif scheduled < today:
            buckets["overdue"].append(task)
        elif scheduled == today:
            buckets["due_today"].append(task)
        else:
            buckets["upcoming"].append(task)
    return buckets


async def complete_task(store: Any, user_id: str, task_id: str, recall_quality: int,
                        notes: str | None = None) -> dict[str, Any]:
    task = await store.get_revision_task(user_id, task_id)
    if task["status"] != "pending":
        raise BadRequestError("Only pending revision tasks can be completed.")
    today = datetime.now(UTC).date()
    sm2 = sm2_update(
        ease_factor=float(task.get("ease_factor") or 2.5),
        interval_days=int(task.get("interval_days") or 1),
        repetition_number=int(task.get("repetition_number") or 0),
        quality=recall_quality,
    )
    completed = await store.update_revision_task(
        user_id, task_id,
        {
            "status": "completed",
            "completed_at": datetime.now(UTC).isoformat(),
            "last_recall_quality": recall_quality,
            "notes": notes if notes is not None else task.get("notes"),
        },
    )
    next_task = await store.create_revision_task(
        user_id,
        {
            "subject_id": task.get("subject_id"),
            "topic_id": task.get("topic_id"),
            "title": task["title"],
            "priority": task.get("priority", 2),
            "scheduled_for": (today + timedelta(days=int(sm2["interval_days"]))).isoformat(),
            "interval_days": sm2["interval_days"],
            "ease_factor": sm2["ease_factor"],
            "repetition_number": sm2["repetition_number"],
        },
    )
    return {
        "completed_task": _bucket(completed, today),
        "next_scheduled_task": _bucket(next_task, today),
    }


async def reschedule_task(store: Any, user_id: str, task_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    task = await store.get_revision_task(user_id, task_id)
    if task["status"] == "completed":
        raise BadRequestError("Completed revision tasks cannot be rescheduled.")
    today = datetime.now(UTC).date()
    fields: dict[str, Any] = {}
    if payload.get("scheduled_for") is not None:
        new_date = payload["scheduled_for"]
        new_date_iso = new_date.isoformat() if hasattr(new_date, "isoformat") else str(new_date)
        fields["scheduled_for"] = new_date_iso
        fields["status"] = "pending"
        fields["rescheduled_count"] = int(task.get("rescheduled_count") or 0) + 1
    if payload.get("status") is not None:
        fields["status"] = payload["status"]
    if payload.get("notes") is not None:
        fields["notes"] = payload["notes"]
    if not fields:
        raise BadRequestError("Nothing to update.")
    updated = await store.update_revision_task(user_id, task_id, fields)
    return _bucket(updated, today)


async def delete_task(store: Any, user_id: str, task_id: str) -> None:
    deleted = await store.delete_revision_task(user_id, task_id)
    if not deleted:
        raise NotFoundError("Revision task not found.")


async def weak_topics(store: Any, user_id: str, *, subject_id: str | None = None,
                      severity: str = "all") -> list[dict[str, Any]]:
    rows = await store.mastery_details(user_id, subject_id=subject_id)
    result = []
    for row in rows:
        level = row.get("weakness_level") or "moderate"
        if level == "none" and int(row.get("attempts_count") or 0) == 0:
            continue
        if level == "none":
            continue
        if severity == "critical" and level != "critical":
            continue
        if severity == "moderate" and level != "moderate":
            continue
        result.append({
            "topic_id": row["topic_id"],
            "topic_name": row["topic_name"],
            "subject_id": row["subject_id"],
            "subject_name": row["subject_name"],
            "mastery_score": float(row["mastery_score"]),
            "accuracy_rate": float(row["accuracy_rate"]),
            "attempts_count": int(row["attempts_count"]),
            "weakness_level": level,
            "misconception_tags": list(row.get("misconception_tags") or []),
            "recommended_action": recommended_action(level),
        })
    return result
