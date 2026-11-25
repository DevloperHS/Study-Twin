"""Chapter revision set (PRD 2.7, US-15)."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from common.errors import ApiError
from core.concept_state import UNDERSTOOD_MASTERY
from db.models import Attempt, Concept, MasteryState, Misconception, Question, SavedNote
from db.scope import scoped
from revision.schemas import (
    ChapterNote,
    ChapterSet,
    LowMasteryConcept,
    MissedQuestion,
    RepeatingBelief,
)

MIN_EVIDENCE_TO_REPEAT = 2


def chapter_revision_set(session: Session, student_id: uuid.UUID, chapter: str,
                         subject: str | None = None) -> ChapterSet:
    """Everything this student should go over again in one chapter. The chapter is its stored name."""
    stmt = select(Concept).where(Concept.chapter == chapter, Concept.status == "approved")
    if subject:
        stmt = stmt.where(Concept.subject == subject)
    concepts = {c.id: c for c in session.scalars(stmt)}
    if not concepts:
        raise ApiError(404, "not_found", "That chapter does not exist.")
    ids = list(concepts)

    attempts = select(Attempt.question_id, Attempt.is_correct, Attempt.created_at, Question.concept_id, Question.stem)
    rows = session.execute(scoped(
        attempts.join(Question, Question.id == Attempt.question_id).where(Question.concept_id.in_(ids))
        .order_by(Attempt.created_at), Attempt, student_id))
    latest = {r.question_id: r for r in rows}  # oldest first, so the last row per question wins
    missed = [
        MissedQuestion(question_id=r.question_id, concept_id=r.concept_id, concept=concepts[r.concept_id].name,
                       stem=r.stem, last_attempted_at=r.created_at)
        for r in sorted(latest.values(), key=lambda r: r.created_at) if not r.is_correct
    ]

    states = scoped(select(MasteryState).where(
        MasteryState.concept_id.in_(ids), MasteryState.evidence_count > 0,
        (MasteryState.state == "shaky") | (MasteryState.mastery < UNDERSTOOD_MASTERY),
    ).order_by(MasteryState.mastery, MasteryState.concept_id), MasteryState, student_id)
    low = [LowMasteryConcept(concept_id=m.concept_id, name=concepts[m.concept_id].name, state=m.state,
                             mastery=m.mastery) for m in session.scalars(states)]

    notes = [
        ChapterNote(note_id=n.id, concept_id=n.concept_id, selected_text=n.selected_text, note_text=n.note_text,
                    created_at=n.created_at)
        for n in session.scalars(scoped(
            select(SavedNote).where(SavedNote.concept_id.in_(ids)).order_by(SavedNote.created_at),
            SavedNote, student_id))
    ]

    beliefs = [
        RepeatingBelief(concept_id=m.concept_id, concept=concepts[m.concept_id].name, belief=m.belief,
                        status=m.status, evidence_count=len(m.evidence))
        for m in session.scalars(scoped(
            select(Misconception).where(Misconception.concept_id.in_(ids), Misconception.status != "resolved")
            .order_by(Misconception.created_at), Misconception, student_id))
        if len(m.evidence) >= MIN_EVIDENCE_TO_REPEAT
    ]
    return ChapterSet(chapter=chapter, missed_questions=missed, low_mastery=low, notes=notes,
                      repeating_beliefs=beliefs)
