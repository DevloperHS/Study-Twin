"""The diagnosis the student sees: weak concepts and wrong beliefs, each with status, evidence and
confidence. Wording comes from `rules.wording` and is always hedged ("may", "evidence")."""

import uuid
from collections import defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from db.models import Attempt, Concept, MasteryState, Misconception, Question
from db.scope import scoped
from misconception import rules, store
from misconception.schemas import DiagnosisOut, WeakConcept, WeakEvidence

SHOWN_EVIDENCE = 5
STATUS_ORDER = {"confirmed": 0, "hypothesis": 1, "challenged": 2, "resolved": 3}


def _weak_text(name: str, evidence_count: int) -> str:
    pieces = "1 piece of evidence" if evidence_count == 1 else f"{evidence_count} pieces of evidence"
    return f"{name} may need more work. This rests on {pieces}, so it is a suggestion, not a verdict."


def _weak_concepts(session: Session, student_id: uuid.UUID, chapter_id: str | None) -> list[WeakConcept]:
    stmt = (select(MasteryState, Concept.name, Concept.chapter).join(Concept, Concept.id == MasteryState.concept_id)
            .where(MasteryState.state == "shaky").order_by(MasteryState.mastery, Concept.name))
    if chapter_id is not None:
        stmt = stmt.where(Concept.chapter == chapter_id)
    rows = session.execute(scoped(stmt, MasteryState, student_id)).all()

    wrong_stmt = (select(Question.concept_id, Attempt.question_id, Attempt.created_at, Attempt.confidence)
                  .join(Question, Question.id == Attempt.question_id)
                  .where(Question.concept_id.in_([m.concept_id for m, _, _ in rows]), Attempt.is_correct.is_(False))
                  .order_by(Attempt.created_at.desc()))
    wrong: dict[uuid.UUID, list[WeakEvidence]] = defaultdict(list)
    for concept_id, question_id, at, confidence in session.execute(scoped(wrong_stmt, Attempt, student_id)):
        if len(wrong[concept_id]) < SHOWN_EVIDENCE:
            wrong[concept_id].append(WeakEvidence(question_id=question_id, at=at.isoformat(), confidence=confidence))

    return [WeakConcept(concept_id=m.concept_id, name=name, chapter=chapter, state=m.state, mastery=m.mastery,
                        confidence=rules.weak_concept_confidence(m.evidence_count, m.mastery),
                        evidence_count=m.evidence_count, evidence=wrong[m.concept_id],
                        text=_weak_text(name, m.evidence_count))
            for m, name, chapter in rows]


def diagnosis(session: Session, student_id: uuid.UUID, chapter_id: str | None = None) -> DiagnosisOut:
    """Weak concepts, wrong beliefs and number-mistake patterns of one student, optionally for one chapter."""
    stmt = select(Misconception, Concept.name).join(Concept, Concept.id == Misconception.concept_id)
    if chapter_id is not None:
        stmt = stmt.where(Concept.chapter == chapter_id)
    items = [store.to_item(row, name) for row, name in session.execute(scoped(stmt, Misconception, student_id))]
    items.sort(key=lambda i: (STATUS_ORDER[i.status], -i.confidence, i.belief))
    return DiagnosisOut(
        weak_concepts=_weak_concepts(session, student_id, chapter_id),
        wrong_beliefs=[i for i in items if i.kind == "belief"],
        number_mistakes=[i for i in items if i.kind == "number_mistake"],
    )
