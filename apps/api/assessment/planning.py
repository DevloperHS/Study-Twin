"""Which questions a run serves. Reads approved content only (the app role cannot see anything else).

Question views carry the stem and options, never a key: see `db.content`.
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Collection

from sqlalchemy import select
from sqlalchemy.orm import Session

from assessment.store import ItemSpec
from db.content import QuestionView, list_approved_questions
from db.models import Concept, ConceptEdge

DIAGNOSTIC_QUESTIONS = 3
TEST_PURPOSES = ("A", "B", "C")


def newest_by_purpose(session: Session, concept_id: uuid.UUID) -> dict[str, QuestionView]:
    """The newest approved version of each purpose (list is ordered by purpose, then version)."""
    return {q.purpose: q for q in list_approved_questions(session, concept_id)}


def chapter_concepts(session: Session, chapter_id: str, subject: str | None) -> list[Concept]:
    stmt = select(Concept).where(Concept.chapter == chapter_id, Concept.status == "approved")
    if subject:
        stmt = stmt.where(Concept.subject == subject)
    return sorted(session.scalars(stmt), key=lambda c: (c.difficulty, c.name, str(c.id)))


def diagnostic_specs(session: Session, concepts: list[Concept]) -> list[ItemSpec]:
    """Up to 3 questions A: key prerequisites from outside the chapter first (most depended-on first),
    then the chapter's own easiest concepts."""
    inside = {c.id for c in concepts}
    edges = session.execute(
        select(ConceptEdge.prerequisite_id).where(ConceptEdge.concept_id.in_(list(inside)))).scalars()
    demand = Counter(p for p in edges if p not in inside)
    outside = {c.id: c for c in session.scalars(select(Concept).where(
        Concept.id.in_(list(demand)), Concept.status == "approved"))}
    ordered = sorted(outside.values(), key=lambda c: (-demand[c.id], c.difficulty, c.name, str(c.id)))
    specs: list[ItemSpec] = []
    for concept in [*ordered, *concepts]:
        if len(specs) == DIAGNOSTIC_QUESTIONS:
            break
        question = newest_by_purpose(session, concept.id).get("A")
        if question and all(s.concept_id != concept.id for s in specs):
            specs.append(ItemSpec(concept.id, question.id, "A"))
    return specs


def topic_test_specs(session: Session, concepts: list[Concept]) -> tuple[list[ItemSpec], list[tuple[Concept, str]]]:
    """A, B, C for each concept. A concept missing an approved question of any purpose is left out."""
    specs: list[ItemSpec] = []
    left_out: list[tuple[Concept, str]] = []
    for concept in sorted(concepts, key=lambda c: (c.difficulty, c.name, str(c.id))):
        found = newest_by_purpose(session, concept.id)
        if all(p in found for p in TEST_PURPOSES):
            specs += [ItemSpec(concept.id, found[p].id, p) for p in TEST_PURPOSES]
        else:
            left_out.append((concept, "No approved question set for this topic yet."))
    return specs, left_out


def root_check_spec(session: Session, concept_id: uuid.UUID) -> ItemSpec | None:
    """One short question for a prerequisite: the transfer question when there is one, else the first."""
    found = newest_by_purpose(session, concept_id)
    purpose = "A" if "A" in found else min(found, default=None)
    return ItemSpec(concept_id, found[purpose].id, purpose) if purpose else None


def replacement_for(session: Session, concept_id: uuid.UUID, purpose: str,
                    exclude: Collection[uuid.UUID]) -> QuestionView | None:
    """Newest approved question of the same concept and purpose that the run does not already hold."""
    candidates = [q for q in list_approved_questions(session, concept_id)
                  if q.purpose == purpose and q.id not in exclude]
    return candidates[-1] if candidates else None
