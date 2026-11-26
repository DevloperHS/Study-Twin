"""Response shapes. A field that is not declared here can not reach a client (no answer keys, no belief links)."""

import uuid
from typing import Any

from pydantic import BaseModel


class FallbackOut(BaseModel):
    steps: list[str]
    image_ref: str | None = None


class InteractiveBlockOut(BaseModel):
    id: uuid.UUID
    concept_id: uuid.UUID
    widget: str
    params: dict[str, Any]
    caption: str
    description: str  # plain text for screen readers
    fallback: FallbackOut
    reviewed_by_person: bool = True  # PRD 2.12: the label for approved content


class PlanOut(BaseModel):
    variant: str  # small_steps | standard | short
    start: dict[str, Any] | None  # param overrides to merge over the block's params; null: use the block's params
    pace: str  # slow | normal | fast
    steps_on: bool
    reason: str


class MapNode(BaseModel):
    id: uuid.UUID
    name: str
    chapter: str  # chapter slug, as in the learner map
    state: str  # not_seen | shaky | understood | solid
    carried_forward: bool
    evidence_count: int


class ConceptMapOut(BaseModel):
    nodes: list[MapNode]
    # `from` is a Python keyword, so an edge is a plain dict: {"from": prerequisite id, "to": the concept that needs it}
    edges: list[dict[str, uuid.UUID]]
