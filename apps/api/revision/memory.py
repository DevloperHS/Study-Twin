"""What a student has practised, and how well it is remembered.

There is no stability column, so the memory of a concept is rebuilt by replaying its history
(attempts, then revision reviews) oldest first through core.forgetting.
"""

import math
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.forgetting import DUE_THRESHOLD, initial_memory, is_due, recall_probability, review
from core.schemas import Confidence, MemoryState
from db.models import Attempt, Concept, LearningEvent, MasteryState, Question
from db.scope import scoped

REVIEW_SOURCE = "revision_review"
REVIEW_EVENT = "question_answered"


@dataclass(frozen=True)
class Step:
    at: datetime
    correct: bool
    confidence: Confidence
    is_attempt: bool  # False for a revision review


@dataclass(frozen=True)
class Practice:
    concept_id: uuid.UUID
    name: str
    chapter: str
    subject: str
    difficulty: int
    state: str
    mastery: float
    memory: MemoryState | None
    wrong: int  # wrong attempts, from the attempts table
    total: int

    def recall(self, now: datetime) -> float | None:
        return None if self.memory is None else recall_probability(self.memory, now)

    def is_due(self, now: datetime) -> bool:
        p = self.recall(now)
        return p is not None and is_due(p)

    def days_since_practice(self, now: datetime) -> int | None:
        if self.memory is None:
            return None
        return max(0, int((now - self.memory.last_practised).total_seconds() // 86400))


def _confidence(value: str | None) -> Confidence:
    try:
        return Confidence(value)
    except ValueError:
        return Confidence.FAIRLY_SURE


def difficulty_unit(difficulty: int) -> float:
    """Concept difficulty 1..5 as the 0..1 core.forgetting expects."""
    return (difficulty - 1) / 4


def replay(steps: list[Step], difficulty: int, last_practised_at: datetime | None) -> MemoryState | None:
    d = difficulty_unit(difficulty)
    memory: MemoryState | None = None
    for step in sorted(steps, key=lambda s: s.at):
        memory = initial_memory(step.at, d) if memory is None else review(
            memory, step.at, step.correct, d, step.confidence)
    if memory is None:
        return None if last_practised_at is None else initial_memory(last_practised_at, d)
    if last_practised_at is not None and last_practised_at > memory.last_practised:
        memory = memory.model_copy(update={"last_practised": last_practised_at})
    return memory


def next_review_at(memory: MemoryState, threshold: float = DUE_THRESHOLD) -> datetime:
    """When recall is expected to cross the threshold."""
    daily = recall_probability(memory, memory.last_practised + timedelta(days=1))
    return memory.last_practised + timedelta(days=math.log(threshold) / math.log(daily))


def load_history(session: Session, student_id: uuid.UUID,
                 concept_ids: set[uuid.UUID] | None = None) -> dict[uuid.UUID, list[Step]]:
    """Every answer and revision review of the student, by concept."""
    history: dict[uuid.UUID, list[Step]] = {}
    attempts = (
        select(Question.concept_id, Attempt.created_at, Attempt.is_correct, Attempt.confidence)
        .join(Question, Question.id == Attempt.question_id)
    )
    for cid, at, ok, conf in session.execute(scoped(attempts, Attempt, student_id)):
        history.setdefault(cid, []).append(Step(at, ok, _confidence(conf), True))
    reviews = select(LearningEvent.concept_id, LearningEvent.occurred_at, LearningEvent.details).where(
        LearningEvent.type == REVIEW_EVENT, LearningEvent.details["source"].astext == REVIEW_SOURCE,
        LearningEvent.concept_id.is_not(None))
    for cid, at, details in session.execute(scoped(reviews, LearningEvent, student_id)):
        history.setdefault(cid, []).append(
            Step(at, bool(details.get("correct")), _confidence(details.get("confidence")), False))
    if concept_ids is not None:
        history = {c: s for c, s in history.items() if c in concept_ids}
    return history


def load_practice(session: Session, student_id: uuid.UUID,
                  concept_ids: set[uuid.UUID] | None = None) -> dict[uuid.UUID, Practice]:
    """Practised (not 'not_seen') approved concepts with their memory and attempt counts."""
    stmt = (
        select(MasteryState, Concept)
        .join(Concept, Concept.id == MasteryState.concept_id)
        .where(Concept.status == "approved", MasteryState.state != "not_seen")
    )
    if concept_ids is not None:
        stmt = stmt.where(MasteryState.concept_id.in_(concept_ids))
    rows = session.execute(scoped(stmt, MasteryState, student_id)).all()
    history = load_history(session, student_id, {m.concept_id for m, _ in rows})
    practice: dict[uuid.UUID, Practice] = {}
    for m, c in rows:
        steps = history.get(c.id, [])
        attempts = [s for s in steps if s.is_attempt]
        practice[c.id] = Practice(
            concept_id=c.id, name=c.name, chapter=c.chapter, subject=c.subject, difficulty=c.difficulty,
            state=m.state,
            mastery=m.mastery, memory=replay(steps, c.difficulty, m.last_practised_at),
            wrong=sum(1 for s in attempts if not s.correct), total=len(attempts))
    return practice
