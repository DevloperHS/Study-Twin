"""Evidence in, learner model out. The database glue around `core`: no rule lives here.

Every function takes a Session from `db.session.student_session` (the caller owns the transaction)
and the student id from the verified token.

After an attempt is stored, its concept is recomputed by replaying all of the concept's attempts in
order through `fold`. One code path serves incremental updates, late-arriving attempts and rebuild.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from common.errors import ApiError
from core.schemas import BeliefRecord, BeliefStatus, Confidence
from db.models import Attempt, Concept, MasteryState, Misconception, Question
from db.scope import scoped
from learner_model.fold import AttemptFact, fold_attempts
from learner_model.read import CONCEPT_OF, concept_status
from learner_model.schemas import RESERVED_KEY, AttemptIn, ConceptStatus

_CONTEXT = Attempt.response["_lm"]["context"].astext
_PURPOSE = Attempt.response["_lm"]["purpose"].astext


@dataclass(frozen=True, slots=True)
class _Question:
    concept_id: uuid.UUID
    purpose: str
    version: int


def _lookup_question(session: Session, question_id: uuid.UUID) -> _Question:
    """Only approved questions of approved concepts are visible to the app role."""
    row = session.execute(
        select(Question.concept_id, Question.purpose, Question.version)
        .join(Concept, Concept.id == Question.concept_id)
        .where(Question.id == question_id)
    ).first()
    if row is None:
        raise ApiError(404, "question_not_found", "That question does not exist.")
    return _Question(*row)


def _lock(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> None:
    """One writer at a time per student and concept, so two answers can never overwrite each other."""
    key = func.hashtextextended(f"{student_id}:{concept_id}", 0)
    session.execute(select(func.pg_advisory_xact_lock(key)))


def _store(session: Session, student_id: uuid.UUID, a: AttemptIn, q: _Question, context: str) -> bool:
    """Save the attempt. False when it was already saved (same id), so nothing changes."""
    _lock(session, student_id, q.concept_id)
    if session.scalar(scoped(select(Attempt.id).where(Attempt.id == a.attempt_id), Attempt, student_id)):
        return False
    snapshot = {"concept_id": str(q.concept_id), "purpose": q.purpose, "context": context}
    inserted = session.execute(
        insert(Attempt)
        .values(
            id=a.attempt_id, student_id=student_id, question_id=a.question_id, question_version=q.version,
            session_id=a.session_id, response={**a.response, RESERVED_KEY: snapshot}, is_correct=a.correct,
            score=a.score, response_ms=a.response_ms,
            confidence=a.confidence.value if a.confidence else None, hints_used=a.hints_used,
            created_at=a.occurred_at,
        )
        .on_conflict_do_nothing(index_elements=[Attempt.id])
        .returning(Attempt.id)
    ).scalar()
    if inserted is None:  # the id belongs to a row we cannot see: another student's
        raise ApiError(409, "attempt_id_taken", "That attempt id is already in use.")
    return True


def _recompute(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> None:
    """Replay the concept's attempts in order and write the resulting mastery row (or none)."""
    rows = session.execute(
        scoped(select(Attempt.is_correct, Attempt.confidence, Attempt.created_at, _PURPOSE, _CONTEXT)
               .where(CONCEPT_OF == str(concept_id)), Attempt, student_id)
        .order_by(Attempt.created_at, Attempt.id)
    ).all()
    facts = [AttemptFact(purpose=p, correct=ok, confidence=Confidence(c) if c else None, at=at, context=ctx)
             for ok, c, at, p, ctx in rows]
    beliefs = [
        BeliefRecord(belief_id=b.belief_key, status=BeliefStatus(b.status),
                     evidence_question_ids=frozenset(map(str, b.evidence)))
        for b in session.scalars(scoped(select(Misconception).where(Misconception.concept_id == concept_id),
                                        Misconception, student_id))
    ]
    folded = fold_attempts(facts, beliefs)

    if folded.evidence_count == 0:
        session.execute(scoped(delete(MasteryState).where(MasteryState.concept_id == concept_id),
                               MasteryState, student_id))
        return
    values = {"mastery": folded.mastery, "evidence_count": folded.evidence_count, "state": folded.state.value,
              "misconception_passed": folded.c_passed, "last_practised_at": folded.last_practised}
    session.execute(
        insert(MasteryState)
        .values(student_id=student_id, concept_id=concept_id, **values)
        .on_conflict_do_update(index_elements=[MasteryState.student_id, MasteryState.concept_id],
                               set_={**values, "updated_at": func.now()})
    )


def _status(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> ConceptStatus:
    status = concept_status(session, student_id, concept_id)
    assert status is not None  # the question was visible, so its concept is
    return status


def record_attempt(session: Session, student_id: uuid.UUID, attempt: AttemptIn) -> ConceptStatus:
    """Save one graded answer and update its concept. Sending the same attempt id again is a no-op."""
    q = _lookup_question(session, attempt.question_id)
    if _store(session, student_id, attempt, q, attempt.context):
        _recompute(session, student_id, q.concept_id)
    return _status(session, student_id, q.concept_id)


def apply_diagnostic(session: Session, student_id: uuid.UUID, results: Sequence[AttemptIn]) -> list[ConceptStatus]:
    """The first, provisional estimate from the chapter's diagnostic questions. One status per concept."""
    if not results:
        raise ApiError(422, "invalid_diagnostic", "A diagnostic needs at least one answer.")
    touched: dict[uuid.UUID, None] = {}
    for a in results:
        q = _lookup_question(session, a.question_id)
        _store(session, student_id, a, q, "diagnostic")
        touched[q.concept_id] = None
    for concept_id in touched:
        _recompute(session, student_id, concept_id)
    return [_status(session, student_id, c) for c in touched]


def apply_topic_test(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID,
                     results: Sequence[AttemptIn]) -> ConceptStatus:
    """The A, B and C answers of one concept, in one call. Returns the new status."""
    questions = [_lookup_question(session, a.question_id) for a in results]
    if sorted(q.purpose for q in questions) != ["A", "B", "C"]:
        raise ApiError(422, "invalid_topic_test", "A topic test needs one answer each for A, B and C.")
    if any(q.concept_id != concept_id for q in questions):
        raise ApiError(422, "invalid_topic_test", "Every answer must be for a question of this concept.")
    pairs = sorted(zip(results, questions, strict=True), key=lambda pair: pair[1].purpose)
    stored = [_store(session, student_id, a, q, "topic_test") for a, q in pairs]
    if any(stored):
        _recompute(session, student_id, concept_id)
    return _status(session, student_id, concept_id)


def refresh_concept(session: Session, student_id: uuid.UUID, concept_id: uuid.UUID) -> ConceptStatus:
    """Recompute one concept, for when something outside the attempts changed (a belief was confirmed)."""
    _lock(session, student_id, concept_id)
    _recompute(session, student_id, concept_id)
    return _status(session, student_id, concept_id)


def rebuild_mastery_from_events(session: Session, student_id: uuid.UUID) -> int:
    """Recompute `mastery_states` from the attempts alone (PRD 4.8). Returns the concepts rebuilt."""
    found = session.scalars(scoped(select(CONCEPT_OF).distinct(), Attempt, student_id)).all()
    concept_ids = [uuid.UUID(c) for c in found]
    for concept_id in concept_ids:
        _lock(session, student_id, concept_id)
        _recompute(session, student_id, concept_id)
    session.execute(scoped(delete(MasteryState).where(MasteryState.concept_id.not_in(concept_ids)),
                           MasteryState, student_id))
    return len(concept_ids)
