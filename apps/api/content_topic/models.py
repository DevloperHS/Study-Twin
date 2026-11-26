"""Content file format, version 1. One Pydantic model per file; `export_schema` turns them into JSON Schema.

Four files per chapter: chapter.json, lessons.json, questions.json, answer_keys.json. The answer key lives in
its own file so a question can be read, shown and exported without it.
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

FORMAT_VERSION = 1
PURPOSE_OPTION_COUNT = {"A": 4, "B": 5, "C": 5}  # A is an MCQ, B and C are MSQ

Status = Literal["draft", "checks_passed", "approved", "pulled"]
Purpose = Literal["A", "B", "C"]
BlockKind = Literal["text", "formula", "diagram", "interactive"]
ContentId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9._-]*$", min_length=1, max_length=120)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
WidgetId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+\.[a-z0-9][a-z0-9-]*$", max_length=80)]
ImageRef = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9/_.-]*$", max_length=200)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Reviewable(Strict):
    """Every item carries a status. `approved` needs a named reviewer (checked by the validator)."""

    status: Status = "draft"
    approved_by: str | None = None
    approved_at: datetime | None = None


class Source(Strict):
    title: Text
    url: str | None = None
    note: str | None = None


class Overview(Strict):
    covers: Text
    why_it_matters: Text
    leads_to: Text


class Concept(Reviewable):
    id: ContentId
    name: Text
    difficulty: int = Field(ge=1, le=5)
    sources: list[Source] = []
    prerequisites: list[ContentId] = []


class Chapter(Reviewable):
    format_version: Literal[1]
    id: ContentId
    subject: ContentId
    title: Text
    version: int = Field(default=1, ge=1, le=99)  # version of the overview text
    overview: Overview
    concepts: list[Concept]


class Fallback(Strict):
    """What a student sees when the widget can not run: a step list with the caption, and maybe a still image."""

    steps: Annotated[list[Text], Field(min_length=1, max_length=30)]
    image_ref: ImageRef | None = None


INTERACTIVE_FIELDS = ("widget", "params", "caption", "description", "fallback")


class LessonBlock(Reviewable):
    """kind `interactive` (docs/specs/visuals.md): names a human-built widget and gives parameters that the
    validator checks against the widget's schema. It has no `body`; the other kinds have no widget fields."""

    id: ContentId
    concept: ContentId
    version: int = Field(default=1, ge=1, le=99)
    kind: BlockKind = "text"
    body: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    formula_terms: list[str] = []
    concept_tags: list[ContentId] = []
    diagram_ref: str | None = None
    widget: WidgetId | None = None
    params: dict[str, Any] | None = None
    caption: Text | None = None
    description: Text | None = None
    fallback: Fallback | None = None
    belief_starts: dict[ContentId, dict[str, Any]] = {}  # belief id -> param overrides that expose that belief

    @model_validator(mode="after")
    def _fields_fit_the_kind(self):
        given = [f for f in INTERACTIVE_FIELDS if getattr(self, f) is not None]
        if self.kind == "interactive":
            missing = [f for f in INTERACTIVE_FIELDS if f not in given]
            if missing:
                raise ValueError(f"an interactive block needs {', '.join(missing)}")
            if self.body.strip():
                raise ValueError("an interactive block has no body: use caption")
        else:
            if given or self.belief_starts:
                raise ValueError("widget, params, caption, description, fallback and belief_starts "
                                 "are only for kind interactive")
            if not self.body.strip():
                raise ValueError("body must not be empty")
        return self


class Lessons(Strict):
    format_version: Literal[1]
    chapter: ContentId
    blocks: list[LessonBlock]


class Option(Strict):
    id: ContentId
    text: Text


class Question(Reviewable):
    id: ContentId
    concept: ContentId
    purpose: Purpose
    version: int = Field(default=1, ge=1, le=99)
    scenario: Text
    prompt: Text
    options: list[Option]


class Questions(Strict):
    format_version: Literal[1]
    chapter: ContentId
    questions: list[Question]


class Belief(Strict):
    id: ContentId
    concept: ContentId
    name: Text
    description: str | None = None


class NumericKey(Strict):
    value: float
    unit: str | None = None
    tolerance: float = 0.0


class AnswerKey(Strict):
    question: ContentId
    correct: list[ContentId]
    option_beliefs: dict[ContentId, ContentId] = {}  # wrong option id -> belief id
    explanation: str | None = None
    numeric_key: NumericKey | None = None


class AnswerKeys(Strict):
    format_version: Literal[1]
    chapter: ContentId
    beliefs: list[Belief] = []
    keys: list[AnswerKey]


# File name (without .json) -> model. Used by the loader and by the schema export.
FILES: dict[str, type[BaseModel]] = {
    "chapter": Chapter,
    "lessons": Lessons,
    "questions": Questions,
    "answer_keys": AnswerKeys,
}
