"""Request and response models. Responses are typed, so a field not declared here cannot reach a client."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

NoteKind = Literal["explanation", "formula", "example", "diagram", "doubt", "question"]
NoteSource = Literal["tap", "pencil", "quiz", "manual"]
NoteStatus = Literal["open", "resolved"]
STATUS_KINDS = ("doubt", "question")  # the kinds that have an open or resolved status
EmbeddingStatus = Literal["ready", "pending", "skipped_private"]
ResultType = Literal["note", "explanation", "concept", "mistake"]

MAX_TEXT = 10_000
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_TEXT)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_TEXT)]


class NoteIn(BaseModel):
    text: Text  # the explanation, formula, example or diagram text that was saved
    note: Note = ""  # the student's own words
    kind: NoteKind
    source_block_id: uuid.UUID | None = None
    concept_id: uuid.UUID | None = None
    source: NoteSource = "manual"
    status: NoteStatus | None = None  # only for doubt and question; they start open
    ai_generated: bool = False  # true when `text` is an AI explanation, so the screen keeps its label
    question_id: uuid.UUID | None = None  # a question note points at the question, never at its answer
    session_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _status_and_question(self):
        if self.kind in STATUS_KINDS:
            self.status = self.status or "open"
        elif self.status is not None:
            raise ValueError("status is only for doubt and question notes")
        if self.kind == "question" and self.question_id is None:
            raise ValueError("a question note needs question_id")
        if self.kind != "question" and self.question_id is not None:
            raise ValueError("question_id is only for question notes")
        return self


class NotePatch(BaseModel):
    text: Text | None = None
    note: Note | None = None
    status: NoteStatus | None = None

    @model_validator(mode="after")
    def _something_to_change(self):
        if self.text is None and self.note is None and self.status is None:
            raise ValueError("send text, note, status or any of them")
        return self


class NoteOut(BaseModel):
    id: uuid.UUID
    source_block_id: uuid.UUID | None
    concept_id: uuid.UUID | None
    chapter_id: uuid.UUID | None
    kind: NoteKind
    text: str
    note: str
    created_at: datetime
    source: NoteSource
    status: NoteStatus | None
    ai_generated: bool
    question_id: uuid.UUID | None
    session_id: uuid.UUID | None
    embedding_status: EmbeddingStatus
    embedding_pending: bool


class NoteList(BaseModel):
    notes: list[NoteOut]


class Link(BaseModel):
    concept_id: uuid.UUID | None = None
    chapter_id: uuid.UUID | None = None
    block_id: uuid.UUID | None = None
    note_id: uuid.UUID | None = None
    question_id: uuid.UUID | None = None


class SearchResult(BaseModel):
    type: ResultType
    id: uuid.UUID
    title: str
    snippet: str | None
    source: str
    score: float
    link: Link


class SearchResponse(BaseModel):
    query: str
    mode: Literal["hybrid", "keyword_only"]
    notice: str | None
    results: list[SearchResult] = Field(default_factory=list)


# ---- the session short note (a typed digest built by plain code from one session's events and notes) ----


class StudiedConcept(BaseModel):
    concept_id: uuid.UUID
    title: str
    blocks_opened: int


class ExplainedItem(BaseModel):
    note_id: uuid.UUID
    text: str
    kind: NoteKind
    ai_generated: bool
    saved: bool
    concept_title: str | None


class DoubtItem(BaseModel):
    note_id: uuid.UUID
    text: str
    status: NoteStatus
    concept_title: str | None


class StruggledQuestion(BaseModel):
    note_id: uuid.UUID
    question_id: uuid.UUID | None
    concept_id: uuid.UUID | None
    text: str  # the question as the student saw it. Never an answer key.
    status: NoteStatus
    concept_title: str | None


class WeakConcept(BaseModel):
    concept_id: uuid.UUID
    title: str
    state: str


class DueNext(BaseModel):
    item_id: uuid.UUID
    concept_id: uuid.UUID
    title: str
    why: str


class ShortNote(BaseModel):
    session_id: uuid.UUID
    minutes: int
    studied: list[StudiedConcept]
    explained: list[ExplainedItem]
    doubts: list[DoubtItem]
    struggled_questions: list[StruggledQuestion]
    weak_concepts: list[WeakConcept]
    due_next: list[DueNext]
