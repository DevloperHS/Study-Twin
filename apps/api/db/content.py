"""Read helpers for approved content. Students only ever see `approved` rows.

Question views carry the stem and the option texts only. Nothing here reads the table that holds
solutions: that lives in db.grading, so no question read can leak it.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from db.models import Concept, ConceptEdge, LessonBlock, Question


@dataclass(frozen=True, slots=True)
class OptionView:
    id: str
    text: str


@dataclass(frozen=True, slots=True)
class QuestionView:
    id: uuid.UUID
    concept_id: uuid.UUID
    purpose: str
    kind: str
    stem: str
    options: tuple[OptionView, ...]
    version: int


@dataclass(frozen=True, slots=True)
class LessonBlockView:
    id: uuid.UUID
    concept_id: uuid.UUID
    position: int
    kind: str
    body: str
    version: int


@dataclass(frozen=True, slots=True)
class ConceptView:
    id: uuid.UUID
    slug: str
    subject: str
    chapter: str
    name: str
    difficulty: int
    sources: list


def _question_view(q: Question) -> QuestionView:
    options = tuple(OptionView(o["id"], o["text"]) for o in q.options)
    return QuestionView(q.id, q.concept_id, q.purpose, q.kind, q.stem, options, q.version)


def list_approved_questions(session: Session, concept_id: uuid.UUID) -> list[QuestionView]:
    stmt = (
        select(Question)
        .where(Question.concept_id == concept_id, Question.status == "approved")
        .order_by(Question.purpose, Question.version)
    )
    return [_question_view(q) for q in session.scalars(stmt)]


def get_approved_question(session: Session, question_id: uuid.UUID) -> QuestionView | None:
    q = session.scalars(select(Question).where(Question.id == question_id, Question.status == "approved")).first()
    return _question_view(q) if q else None


def list_approved_lesson_blocks(session: Session, concept_id: uuid.UUID) -> list[LessonBlockView]:
    stmt = (
        select(LessonBlock)
        .where(LessonBlock.concept_id == concept_id, LessonBlock.status == "approved")
        .order_by(LessonBlock.position)
    )
    return [LessonBlockView(b.id, b.concept_id, b.position, b.kind, b.body, b.version) for b in session.scalars(stmt)]


def get_approved_concept(session: Session, concept_id: uuid.UUID) -> ConceptView | None:
    c = session.scalars(select(Concept).where(Concept.id == concept_id, Concept.status == "approved")).first()
    if c is None:
        return None
    return ConceptView(c.id, c.slug, c.subject, c.chapter, c.name, c.difficulty, c.sources)


def list_prerequisite_ids(session: Session, concept_id: uuid.UUID) -> list[uuid.UUID]:
    """Direct prerequisites that are approved."""
    stmt = (
        select(ConceptEdge.prerequisite_id)
        .join(Concept, Concept.id == ConceptEdge.prerequisite_id)
        .where(ConceptEdge.concept_id == concept_id, Concept.status == "approved")
    )
    return list(session.scalars(stmt))
