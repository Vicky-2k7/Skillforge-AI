from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class APIModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProfileUpdate(APIModel):
    full_name: str | None = Field(default=None, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=500)
    learner_category: Literal["school", "college", "competitive_exam", "independent", "professional"] | None = None
    timezone: str | None = Field(default=None, max_length=64)


class PreferencesUpdate(APIModel):
    default_explanation_depth: Literal["beginner", "intermediate", "advanced", "exam_focused"] | None = None
    preferred_quiz_difficulty: Literal["easy", "medium", "hard", "adaptive"] | None = None
    daily_study_goal_minutes: int | None = Field(default=None, ge=5, le=720)
    tutor_hint_strictness: Literal["socratic", "guided", "concise"] | None = None
    preferred_ai_provider: Literal["gemini", "openai"] | None = None


class SubjectCreate(APIModel):
    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=400)
    color_hex: str = Field(default="#2DD4BF", pattern=r"^#[0-9A-Fa-f]{6}$")
    target_exam_date: date | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        return value.strip()


class SubjectUpdate(APIModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=400)
    color_hex: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    target_exam_date: date | None = None


class ProcessRequest(APIModel):
    job_type: Literal["ingest_document", "reembed_document"] = "ingest_document"


class AskRequest(APIModel):
    question: str = Field(min_length=2, max_length=1200)
    top_k: int = Field(default=6, ge=1, le=12)


class ExplainPassageRequest(APIModel):
    passage: str = Field(min_length=10, max_length=6000)
    style: Literal["simpler", "example", "exam", "deeper"] = "simpler"


class CompareRequest(APIModel):
    document_b_id: str = Field(min_length=1)
    document_a_id: str | None = None


class InsightGenerateRequest(APIModel):
    regenerate: bool = False
    count: int = Field(default=8, ge=1, le=20)
    summary_format: Literal["short", "medium", "detailed"] = "medium"
    scope_type: Literal["full", "chapter", "topic"] = "full"
    scope_id: str | None = None


class FlashcardCreate(APIModel):
    front: str = Field(min_length=1, max_length=400)
    back: str = Field(min_length=1, max_length=2000)
    source_page: int | None = Field(default=None, ge=1)


class FlashcardUpdate(APIModel):
    front: str = Field(min_length=1, max_length=400)
    back: str = Field(min_length=1, max_length=2000)


class FlashcardGenerateRequest(APIModel):
    count: int = Field(default=8, ge=1, le=20)


class StudyGuideUpdate(APIModel):
    title: str = Field(min_length=1, max_length=200)
    content_markdown: str = Field(min_length=1, max_length=60000)
    structured_sections: list[dict] = Field(default_factory=list, max_length=40)


class TutorSessionCreate(APIModel):
    subject_id: str
    document_id: str | None = None
    topic_id: str | None = None
    mode: Literal["socratic", "concept_check", "exam_prep"] = "socratic"
    title: str | None = Field(default=None, max_length=160)
    initial_question: str | None = Field(default=None, max_length=2000)


class TutorMessageCreate(APIModel):
    content: str = Field(min_length=1, max_length=4000)


class TutorHintRequest(APIModel):
    target_hint_level: int | None = Field(default=None, ge=1, le=3)


class TutorSessionUpdate(APIModel):
    status: Literal["active", "completed", "archived"] | None = None
    title: str | None = Field(default=None, min_length=1, max_length=160)


class QuizGenerateRequest(APIModel):
    subject_id: str
    document_id: str | None = None
    topic_id: str | None = None
    difficulty: Literal["easy", "medium", "hard", "adaptive"] = "adaptive"
    quiz_type: Literal["mcq", "short_answer", "mixed"] = "mixed"
    question_count: int = Field(default=5, ge=1, le=50)
    title: str | None = Field(default=None, max_length=160)


class QuizResponseInput(APIModel):
    question_id: str
    user_answer: str = Field(default="", max_length=4000)
    response_time_seconds: int | None = Field(default=None, ge=0)


class QuizSubmitRequest(APIModel):
    duration_seconds: int | None = Field(default=None, ge=0, le=86400)
    responses: list[QuizResponseInput] = Field(min_length=1, max_length=50)


class RevisionCreateRequest(APIModel):
    title: str | None = Field(default=None, max_length=200)
    topic_id: str | None = None
    subject_id: str | None = None
    scheduled_for: date
    priority: int = Field(default=2, ge=1, le=3)
    notes: str | None = Field(default=None, max_length=1000)


class RevisionCompleteRequest(APIModel):
    recall_quality: int = Field(ge=0, le=5)
    notes: str | None = Field(default=None, max_length=1000)


class RevisionRescheduleRequest(APIModel):
    scheduled_for: date | None = None
    status: Literal["pending", "skipped"] | None = None
    notes: str | None = Field(default=None, max_length=1000)
