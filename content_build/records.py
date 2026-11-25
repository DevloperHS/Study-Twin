"""What is saved per concept (the checkpoint) and what the pipeline remembers about a chapter."""

from __future__ import annotations

from pydantic import BaseModel

from content_build.drafts import LessonDraft, QuestionDraft


class Decision(BaseModel):
    question: str  # "A", "B", "C" or "-" for the whole concept
    step: str  # code_check | blind_check_1 | blind_check_2 | rewrite | lesson
    outcome: str  # keep | rewrite | drop | pass | fail
    detail: str = ""


class ConceptRecord(BaseModel):
    concept: str
    chapter: str
    state: str  # "done": every step finished and A, B, C kept; "held": cannot be written yet
    reason: str = ""
    lesson: LessonDraft | None = None
    questions: list[QuestionDraft] = []  # the kept questions
    drafted: int = 0
    dropped: list[str] = []  # purpose letters
    decisions: list[Decision] = []
