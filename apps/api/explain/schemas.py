"""Request and response models of POST /api/v1/explain."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Mode = Literal["explain", "simpler", "steps", "example"]
Level = Literal["basic", "standard", "advanced"]
SpanKind = Literal["word", "formula", "line", "concept"]

LABEL_AI = "AI explanation"
LABEL_REVIEWED = "Reviewed by a person"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SpanSelection(_Strict):
    start: int = Field(ge=0)
    end: int = Field(gt=0)
    kind: SpanKind


class TermSelection(_Strict):
    term_id: str = Field(min_length=1, max_length=64)


class ExplainRequest(_Strict):
    block_id: uuid.UUID
    selection: SpanSelection | TermSelection
    mode: Mode = "explain"
    level: Level = "standard"


class ExplainResponse(BaseModel):
    text: str
    label: Literal["AI explanation", "Reviewed by a person"]
    source_block_ids: list[uuid.UUID]
    from_cache: bool = False
    fallback: bool = False
    reason: Literal["limit", "unavailable"] | None = None
    has_numbers: bool = False
