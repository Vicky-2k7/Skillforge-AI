from __future__ import annotations

# Deterministic learning algorithms shared by quiz, weakness and revision services.

DIFFICULTY_MULTIPLIER = {"easy": 0.9, "medium": 1.0, "hard": 1.1}


def classify_weakness(mastery_score: float, attempts_count: int, latest_accuracy: float | None = None) -> str:
    if mastery_score < 50 or (attempts_count >= 2 and latest_accuracy is not None and latest_accuracy < 0.55):
        return "critical"
    if mastery_score < 75:
        return "moderate"
    return "none"


def update_mastery(existing: dict | None, *, topic_accuracy: float, difficulty: str,
                   correct_count: int, incorrect_count: int, tags: list[str]) -> dict:
    multiplier = DIFFICULTY_MULTIPLIER.get(difficulty, 1.0)
    adjusted = max(0.0, min(100.0, topic_accuracy * 100.0 * multiplier))
    attempts_count = int((existing or {}).get("attempts_count") or 0) + correct_count + incorrect_count
    total_correct = int((existing or {}).get("correct_count") or 0) + correct_count
    total_attempts = int((existing or {}).get("attempts_count") or 0) + correct_count + incorrect_count
    previous_mastery = float((existing or {}).get("mastery_score") or 0.0)
    if existing and int(existing.get("attempts_count") or 0) > 0:
        mastery = 0.65 * previous_mastery + 0.35 * adjusted
    else:
        mastery = adjusted
    mastery = round(max(0.0, min(100.0, mastery)), 2)
    accuracy_rate = round(total_correct / total_attempts, 4) if total_attempts else 0.0
    previous_tags = list((existing or {}).get("misconception_tags") or [])
    merged_tags = list(dict.fromkeys([*previous_tags, *[t for t in tags if t]]))[:12]
    previous_streak = int((existing or {}).get("streak_count") or 0)
    if latest := topic_accuracy >= 0.75:
        streak = previous_streak + 1
    elif topic_accuracy >= 0.5:
        streak = previous_streak
    else:
        streak = 0
    _ = latest
    return {
        "mastery_score": mastery,
        "accuracy_rate": min(1.0, max(0.0, accuracy_rate)),
        "attempts_count": attempts_count,
        "correct_count": total_correct,
        "incorrect_count": int((existing or {}).get("incorrect_count") or 0) + incorrect_count,
        "streak_count": streak,
        "weakness_level": classify_weakness(mastery, attempts_count, topic_accuracy),
        "misconception_tags": merged_tags,
    }


def sm2_update(*, ease_factor: float, interval_days: int, repetition_number: int, quality: int) -> dict:
    """Adapted SM-2 spaced repetition update. quality is 0..5."""
    quality = max(0, min(5, int(quality)))
    ease = float(ease_factor)
    ease = max(1.30, ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))
    ease = round(ease, 2)
    if quality < 3:
        repetition = 0
        interval = 1
    else:
        repetition = int(repetition_number) + 1
        if repetition_number == 0:
            interval = 1
        elif repetition_number == 1:
            interval = 6
        else:
            interval = max(1, round(int(interval_days) * ease))
        _ = repetition
    return {
        "ease_factor": ease,
        "interval_days": max(1, int(interval)),
        "repetition_number": int(repetition_number) + 1 if quality >= 3 else 0,
        "next_quality": quality,
    }


def adaptive_difficulty(average_mastery: float | None) -> str:
    if average_mastery is None:
        return "medium"
    if average_mastery < 50:
        return "easy"
    if average_mastery < 75:
        return "medium"
    return "hard"


def recommended_action(weakness_level: str) -> str:
    if weakness_level == "critical":
        return "tutor"
    if weakness_level == "moderate":
        return "quiz"
    return "studio"
