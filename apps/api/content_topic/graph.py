"""The prerequisite graph as plain dicts, for core.root_cause and core.refresher (which do no I/O)."""

from __future__ import annotations

import uuid
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from content_topic.ids import chapter_uuid
from db.models import Concept, ConceptEdge


def prerequisites_map(session: Session, chapter_ids: Iterable[uuid.UUID | str]) -> dict[str, list[str]]:
    """Concept id -> its direct prerequisites, as strings. Approved concepts only.

    Holds every approved concept of the given chapters and everything reachable below them, even in other
    chapters, so a root-cause walk never meets a missing node. Chapter ids are `ids.chapter_uuid` values.
    """
    wanted = {uuid.UUID(str(c)) for c in chapter_ids}
    if not wanted:
        return {}
    approved = session.scalars(select(Concept).where(Concept.status == "approved"))
    frontier = {c.id for c in approved if chapter_uuid(c.subject, c.chapter) in wanted}
    result: dict[str, list[str]] = {}
    while frontier:
        edges = session.execute(
            select(ConceptEdge.concept_id, ConceptEdge.prerequisite_id)
            .join(Concept, Concept.id == ConceptEdge.prerequisite_id)
            .where(ConceptEdge.concept_id.in_(frontier), Concept.status == "approved")
        ).all()
        for concept_id in frontier:
            result[str(concept_id)] = sorted(str(p) for c, p in edges if c == concept_id)
        frontier = {p for _, p in edges if str(p) not in result}
    return result
