"""Read model: what the learner model knows, with how much evidence it rests on.

Never states a weakness as fact: every row carries its evidence count and a plain evidence line.
"""

import uuid
from collections.abc import Sequence

from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from core.schemas import ConceptState
from db.models import Attempt, Concept, MasteryState, Misconception
from db.scope import scoped
from learner_model.fold import (
    DIAGNOSTIC,
    estimate_confidence,
    evidence_note,
    is_carried_forward,
    is_provisional,
)
from learner_model.schemas import BeliefOut, ConceptDetail, ConceptStatus

CONCEPT_OF = Attempt.response["_lm"]["concept_id"].astext  # the snapshot `service` stores per attempt
_CONTEXT = Attempt.response["_lm"]["context"].astext
_PURPOSE = Attempt.response["_lm"]["purpose"].astext


def _evidence_by_concept(session: Session, student_id: uuid.UUID, concept_ids: Sequence[uuid.UUID]) -> dict:
    """concept id -> (wrong answers, answers outside the diagnostic, purposes answered outside it)."""
    outside_diagnostic = _CONTEXT != DIAGNOSTIC
    stmt = (
        select(
            CONCEPT_OF,
            func.count().filter(Attempt.is_correct.is_(False)),
            func.count().filter(outside_diagnostic),
            func.array_agg(distinct(_PURPOSE)).filter(outside_diagnostic),
        )
        .where(CONCEPT_OF.in_([str(c) for c in concept_ids]))
        .group_by(CONCEPT_OF)
    )
    rows = session.execute(scoped(stmt, Attempt, student_id))
    return {uuid.UUID(cid): (wrong, outside, frozenset(purposes or ())) for cid, wrong, outside, purposes in rows}


def _statuses(session: Session, student_id: uuid.UUID, concepts: Sequence[Concept]) -> list[ConceptStatus]:
    ids = [c.id for c in concepts]
    mastery = {
        m.concept_id: m
        for m in session.scalars(scoped(select(MasteryState).where(MasteryState.concept_id.in_(ids)),
                                        MasteryState, student_id))
    }
    evidence = _evidence_by_concept(session, student_id, ids)

    out = []
    for c in concepts:
        m = mastery.get(c.id)
        wrong, outside, purposes = evidence.get(c.id, (0, 0, frozenset()))
        total = m.evidence_count if m else 0
        state = ConceptState(m.state) if m else ConceptState.NOT_SEEN
        provisional = is_provisional(total, outside)
        out.append(ConceptStatus(
            concept_id=c.id, slug=c.slug, name=c.name, subject=c.subject, chapter=c.chapter,
            mastery=m.mastery if m else None, state=state, evidence_count=total, wrong_count=wrong,
            provisional=provisional, last_practised_at=m.last_practised_at if m else None,
            carried_forward=is_carried_forward(state, purposes),
            estimate_confidence=estimate_confidence(total, provisional),
            evidence_note=evidence_note(total, wrong, provisional),
        ))
    return out


def learner_map(session: Session, student_id: uuid.UUID, chapter_id: str | None = None) -> list[ConceptStatus]:
    """Every visible concept (optionally one chapter), including the ones not seen yet."""
    stmt = select(Concept).order_by(Concept.subject, Concept.chapter, Concept.name, Concept.slug)
    if chapter_id is not None:
        stmt = stmt.where(Concept.chapter == chapter_id)
    return _statuses(session, student_id, list(session.scalars(stmt)))


def concept_status(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> ConceptStatus | None:
    concept = session.get(Concept, concept_id)
    return _statuses(session, student_id, [concept])[0] if concept else None


def concept_detail(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> ConceptDetail | None:
    status = concept_status(session, student_id, concept_id)
    if status is None:
        return None
    beliefs = session.scalars(
        scoped(select(Misconception).where(Misconception.concept_id == concept_id), Misconception, student_id)
        .order_by(Misconception.created_at)
    )
    return ConceptDetail(
        **status.model_dump(),
        beliefs=[BeliefOut(belief_key=b.belief_key, hypothesis=b.hypothesis, status=b.status,
                           confidence=b.confidence, evidence_count=len(b.evidence)) for b in beliefs],
    )
