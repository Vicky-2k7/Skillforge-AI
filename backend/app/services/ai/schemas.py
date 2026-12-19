from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Citation(StrictModel):
    page_number: int = Field(ge=1)
    chunk_id: str | None = None
    excerpt: str | None = Field(default=None, max_length=600)


class SummaryOutput(StrictModel):
    summary_markdown: str = Field(min_length=20)
    key_takeaways: list[str] = Field(default_factory=list, max_length=12)
    citations: list[Citation] = Field(default_factory=list, max_length=12)


class ChapterSummaryItem(StrictModel):
    title: str = Field(min_length=1, max_length=200)
    summary_markdown: str = Field(min_length=10)
    key_points: list[str] = Field(default_factory=list, max_length=10)
    page_start: int | None = Field(default=None, ge=1)
    page_end: int | None = Field(default=None, ge=1)


class ChapterSummariesOutput(StrictModel):
    chapters: list[ChapterSummaryItem] = Field(min_length=1, max_length=40)


class KeywordItem(StrictModel):
    term: str = Field(min_length=1, max_length=120)
    importance: Literal["high", "medium", "low"] = "medium"
    explanation: str = Field(min_length=5, max_length=600)
    pages: list[int] = Field(default_factory=list, max_length=20)


class ConceptItem(StrictModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(min_length=5, max_length=600)
    pages: list[int] = Field(default_factory=list, max_length=20)


class KeywordsOutput(StrictModel):
    keywords: list[KeywordItem] = Field(min_length=1, max_length=40)
    concepts: list[ConceptItem] = Field(default_factory=list, max_length=25)


class GlossaryItem(StrictModel):
    term: str = Field(min_length=1, max_length=120)
    simple_definition: str = Field(min_length=5, max_length=400)
    detailed_explanation: str = Field(min_length=10, max_length=1200)
    pages: list[int] = Field(default_factory=list, max_length=15)


class GlossaryOutput(StrictModel):
    terms: list[GlossaryItem] = Field(min_length=1, max_length=40)


class FormulaVariable(StrictModel):
    symbol: str = Field(min_length=1, max_length=30)
    meaning: str = Field(min_length=1, max_length=200)


class FormulaItem(StrictModel):
    name: str = Field(min_length=1, max_length=160)
    expression: str = Field(min_length=1, max_length=400)
    meaning: str = Field(min_length=5, max_length=600)
    variables: list[FormulaVariable] = Field(default_factory=list, max_length=15)
    pages: list[int] = Field(default_factory=list, max_length=15)


class FormulasOutput(StrictModel):
    formulas: list[FormulaItem] = Field(default_factory=list, max_length=30)


class TableItem(StrictModel):
    title: str = Field(min_length=1, max_length=200)
    headers: list[str] = Field(min_length=1, max_length=12)
    rows: list[list[str]] = Field(default_factory=list, max_length=60)
    pages: list[int] = Field(default_factory=list, max_length=15)

    @field_validator("rows")
    @classmethod
    def cap_cells(cls, rows: list[list[str]]) -> list[list[str]]:
        return [[str(cell)[:400] for cell in row[:12]] for row in rows]


class TablesOutput(StrictModel):
    tables: list[TableItem] = Field(default_factory=list, max_length=15)


class ConceptNode(StrictModel):
    id: str = Field(min_length=1, max_length=60)
    label: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=400)
    pages: list[int] = Field(default_factory=list, max_length=15)


class ConceptEdge(StrictModel):
    source: str = Field(min_length=1, max_length=60)
    target: str = Field(min_length=1, max_length=60)
    relation: str = Field(min_length=1, max_length=80)


class ConceptMapOutput(StrictModel):
    nodes: list[ConceptNode] = Field(min_length=2, max_length=40)
    edges: list[ConceptEdge] = Field(default_factory=list, max_length=80)


class StudyGuideSection(StrictModel):
    heading: str = Field(min_length=1, max_length=160)
    content_markdown: str = Field(min_length=10)
    key_points: list[str] = Field(default_factory=list, max_length=12)
    pages: list[int] = Field(default_factory=list, max_length=15)


class StudyGuideOutput(StrictModel):
    title: str = Field(min_length=1, max_length=200)
    sections: list[StudyGuideSection] = Field(min_length=1, max_length=20)
    review_questions: list[str] = Field(default_factory=list, max_length=15)


class FlashcardDraft(StrictModel):
    front: str = Field(min_length=3, max_length=400)
    back: str = Field(min_length=3, max_length=1000)
    page_number: int | None = Field(default=None, ge=1)


class FlashcardsOutput(StrictModel):
    cards: list[FlashcardDraft] = Field(min_length=1, max_length=30)


class TutorTurnOutput(StrictModel):
    assessment: Literal["correct", "partial", "misconception", "off_track", "unknown"]
    detected_misconception: str | None = None
    understanding_verified: bool = False
    reply: str = Field(min_length=5, max_length=3000)
    progression: Literal["diagnose", "hint1", "hint2", "explain", "verify"]
    source_pages: list[int] = Field(default_factory=list, max_length=8)


class AskCitation(StrictModel):
    page_number: int = Field(ge=1)
    chunk_id: str | None = None
    quote: str | None = Field(default=None, max_length=300)


class AskOutput(StrictModel):
    answer_markdown: str = Field(min_length=2, max_length=4000)
    sufficient_information: bool = True
    citations: list[AskCitation] = Field(default_factory=list, max_length=8)


class ExplainPassageOutput(StrictModel):
    explanation_markdown: str = Field(min_length=10, max_length=4000)
    key_points: list[str] = Field(default_factory=list, max_length=10)
    citations: list[Citation] = Field(default_factory=list, max_length=8)


class ComparisonDifference(StrictModel):
    aspect: str = Field(min_length=1, max_length=160)
    doc_a: str = Field(min_length=1, max_length=600)
    doc_b: str = Field(min_length=1, max_length=600)


class CompareOutput(StrictModel):
    summary: str = Field(min_length=10, max_length=2000)
    similarities: list[str] = Field(default_factory=list, max_length=12)
    differences: list[ComparisonDifference] = Field(default_factory=list, max_length=20)


class KnowledgeGapItem(StrictModel):
    topic: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=5, max_length=600)
    evidence: str = Field(min_length=1, max_length=400)
    pages: list[int] = Field(default_factory=list, max_length=10)


class KnowledgeGapsOutput(StrictModel):
    gaps: list[KnowledgeGapItem] = Field(default_factory=list, max_length=20)
    coverage_summary: str = Field(min_length=5, max_length=1200)


class ExamPrepOutput(StrictModel):
    key_concepts: list[str] = Field(min_length=1, max_length=30)
    revision_notes: str = Field(min_length=20, max_length=12000)
    practice_prompts: list[str] = Field(default_factory=list, max_length=20)
    citations: list[Citation] = Field(default_factory=list, max_length=20)


class QuizQuestionOption(StrictModel):
    id: str = Field(min_length=1, max_length=4)
    text: str = Field(min_length=1, max_length=500)


class QuizGeneratedQuestion(StrictModel):
    question_type: Literal["mcq", "short_answer"]
    prompt: str = Field(min_length=5, max_length=1500)
    options: list[QuizQuestionOption] = Field(default_factory=list, max_length=6)
    correct_answer: str = Field(min_length=1, max_length=1500)
    explanation: str = Field(min_length=5, max_length=1500)
    difficulty: Literal["easy", "medium", "hard"]
    topic_name: str | None = Field(default=None, max_length=160)
    source_page_numbers: list[int] = Field(default_factory=list, max_length=8)


class QuizGenerationOutput(StrictModel):
    questions: list[QuizGeneratedQuestion] = Field(min_length=1, max_length=50)


class ShortAnswerEvaluation(StrictModel):
    score_awarded: Literal[0.0, 0.5, 1.0]
    is_correct: bool
    feedback: str = Field(min_length=2, max_length=800)
    misconception_detected: str | None = Field(default=None, max_length=200)


class TopicOutlineItem(StrictModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=500)
    start_page: int | None = Field(default=None, ge=1)
    end_page: int | None = Field(default=None, ge=1)


class ChapterOutlineItem(StrictModel):
    title: str = Field(min_length=1, max_length=200)
    start_page: int | None = Field(default=None, ge=1)
    end_page: int | None = Field(default=None, ge=1)
    summary: str = Field(default="", max_length=500)
    topics: list[TopicOutlineItem] = Field(default_factory=list, max_length=12)


class OutlineOutput(StrictModel):
    chapters: list[ChapterOutlineItem] = Field(min_length=1, max_length=40)
