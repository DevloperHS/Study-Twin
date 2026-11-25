"""Request and response models. Responses are typed, so a field not declared here cannot reach a client."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

NoteKind = Literal["explanation", "formula", "example", "diagram"]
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


class NotePatch(BaseModel):
    text: Text | None = None
    note: Note | None = None

    @model_validator(mode="after")
    def _something_to_change(self):
        if self.text is None and self.note is None:
            raise ValueError("send text, note or both")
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
