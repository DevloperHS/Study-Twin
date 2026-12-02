"""Routes of the behaviour component, all under /api/v1 and all behind `require_consent`.

    POST /behaviour/quiz-run   one chapter-quiz run (answers with their timing) as quiz_answered / quiz_finished events
    GET  /behaviour/profile    counts and durations of what the student did in one chapter (notes and quiz), folded from events
    GET  /behaviour/coverage   pages opened out of pages in the book, for every chapter (the progress bars)
    GET  /behaviour/flags      hints for one chapter (pages not opened, quick reading, fast wrong answers) against the student's own pace

The chapter quiz is checked on the phone against the app's own bank, so the server cannot grade it. The browser may not
send quiz events itself (it could forge them), so it sends one run here and the server writes the events. `correct` is
the phone's report: a SIGNAL that never changes a mastery value, a state or an attempt. The student id comes from the
token only. Mount with `app.include_router(router)`.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import Engine, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from behaviour.chapters import CHAPTER_BOOKS
from behaviour.fold import coverage_of, fold_profile, split_by_chapter
from behaviour.rules import build_baseline, compute_flags
from behaviour.schemas import Baseline, BehaviourProfile, CoverageOut, Flags
from behaviour.store import read_chapter_events, read_student_events
from common.auth import get_engine
from common.errors import ApiError
from db.models import LearningEvent
from db.session import student_session
from events_audit import tables as t
from events_audit.events import (
    MAX_QUIZ_MS,
    MAX_QUIZ_QUESTIONS,
    MAX_QUIZ_RUN_MS,
    QUIZ_TIERS,
    QuizAnswered,
    QuizFinished,
)
from events_audit.store import record_events
from identity_consent.deps import require_consent
from search import struggle

router = APIRouter(prefix="/api/v1", tags=["behaviour"])

StudentId = Annotated[uuid.UUID, Depends(require_consent)]
Db = Annotated[Engine, Depends(get_engine)]
SLUG = r"^[a-z0-9][a-z0-9-]{0,79}$"


class Strict(BaseModel):
    """No unknown keys, and no coercion: a number must be sent as a number and a boolean as a boolean."""

    model_config = ConfigDict(extra="forbid", strict=True)


class QuizAnswerIn(Strict):
    question_id: str = Field(pattern=SLUG)
    # The question's own text, sent only for an answer that was wrong or slow, so it can go into the student's short note.
    # It is the app's quiz text, never anything the student typed.
    stem: str | None = Field(default=None, max_length=2000)
    tier: str
    correct: bool
    answer_ms: int = Field(ge=0, le=MAX_QUIZ_MS)
    review_ms: int = Field(ge=0, le=MAX_QUIZ_MS)

    @model_validator(mode="after")
    def _tier(self):
        if self.tier not in QUIZ_TIERS:
            raise ValueError(f"tier is one of {', '.join(QUIZ_TIERS)}")
        return self


class QuizRunIn(Strict):
    idempotency_key: str = Field(min_length=8, max_length=100, pattern=r"^[A-Za-z0-9_.:\-]+$")
    chapter_id: str = Field(pattern=SLUG)
    served: int = Field(ge=1, le=MAX_QUIZ_QUESTIONS)
    finished: bool
    total_ms: int = Field(ge=0, le=MAX_QUIZ_RUN_MS)
    answers: list[QuizAnswerIn] = Field(min_length=1, max_length=MAX_QUIZ_QUESTIONS)

    @model_validator(mode="after")
    def _consistent(self):
        if self.chapter_id not in CHAPTER_BOOKS:
            raise ValueError("chapter_id is not a chapter with a notes book and quiz")
        ids = [a.question_id for a in self.answers]
        if len(set(ids)) != len(ids):
            raise ValueError("a question is answered once per run")
        if len(self.answers) > self.served:
            raise ValueError("more answers than questions served")
        if self.finished and len(self.answers) != self.served:
            raise ValueError("a finished run answers every question served")
        return self


class QuizRunOut(BaseModel):
    accepted: int
    duplicate: bool


@router.post("/behaviour/quiz-run", response_model=QuizRunOut)
def post_quiz_run(body: QuizRunIn, student_id: StudentId, engine: Db) -> QuizRunOut:
    events: list[QuizAnswered | QuizFinished] = [
        QuizAnswered(type="quiz_answered", details={
            "chapter_id": body.chapter_id, "question_id": a.question_id, "tier": a.tier, "correct": a.correct,
            "answer_ms": a.answer_ms, "review_ms": a.review_ms})
        for a in body.answers
    ]
    if body.finished:
        events.append(QuizFinished(type="quiz_finished", details={
            "chapter_id": body.chapter_id, "served": body.served, "answered": len(body.answers),
            "correct": sum(a.correct for a in body.answers), "total_ms": body.total_ms}))
    try:
        with student_session(engine, student_id) as s:
            claimed = s.execute(
                pg_insert(t.event_batches)
                .values(student_id=student_id, idempotency_key=body.idempotency_key, event_count=len(events))
                .on_conflict_do_nothing()
                .returning(t.event_batches.c.event_count)
            ).first()
            if claimed is None:  # this run was already saved: a retry
                count = s.execute(
                    select(t.event_batches.c.event_count).where(
                        t.event_batches.c.student_id == student_id,
                        t.event_batches.c.idempotency_key == body.idempotency_key,
                    )
                ).scalar_one()
                return QuizRunOut(accepted=count, duplicate=True)
            record_events(s, student_id, events)
            _notes_for_struggled(s, student_id, body)
    except ValueError as exc:  # an event the server built did not pass its own check
        raise ApiError(422, "invalid_quiz_run", str(exc)) from None
    return QuizRunOut(accepted=len(events), duplicate=False)


def _notes_for_struggled(s, student_id: uuid.UUID, body: QuizRunIn) -> None:
    """A quiz question the student keeps missing (wrong twice) or took a long time on goes into their notes by itself,
    and a later right answer marks it solved. Counted from the saved answer events, so a retried run counts once."""
    for a in body.answers:
        wrong = s.scalar(
            select(func.count()).select_from(LearningEvent).where(
                LearningEvent.student_id == student_id, LearningEvent.type == "quiz_answered",
                LearningEvent.details["chapter_id"].astext == body.chapter_id,
                LearningEvent.details["question_id"].astext == a.question_id,
                LearningEvent.details["correct"].astext == "false")) or 0
        struggle.after_quiz_answer(s, student_id, chapter_id=body.chapter_id, question_id=a.question_id, stem=a.stem,
                                   correct=a.correct, answer_ms=a.answer_ms, wrong_count=wrong)


@router.get("/behaviour/profile", response_model=BehaviourProfile)
def get_profile(student_id: StudentId, engine: Db, chapter_id: str = Query(pattern=SLUG)) -> BehaviourProfile:
    """Built from the student's events each time, so it is never out of date and there is nothing extra to erase."""
    if chapter_id not in CHAPTER_BOOKS:
        raise ApiError(404, "unknown_chapter", "That chapter has no notes book and quiz yet.")
    with student_session(engine, student_id) as s:
        events = read_chapter_events(s, student_id, chapter_id)
    return fold_profile(chapter_id, events)


class FlagsOut(BaseModel):
    chapter_id: str
    baseline: Baseline
    flags: Flags


@router.get("/behaviour/flags", response_model=FlagsOut)
def get_flags(student_id: StudentId, engine: Db, chapter_id: str = Query(pattern=SLUG)) -> FlagsOut:
    """Flags are hints for the quiz to use. They carry the numbers behind them and are never shown to the student as a verdict.
    The baseline is the student's usual pace in their other chapters."""
    if chapter_id not in CHAPTER_BOOKS:
        raise ApiError(404, "unknown_chapter", "That chapter has no notes book and quiz yet.")
    with student_session(engine, student_id) as s:
        by_chapter = split_by_chapter(read_student_events(s, student_id))  # one read for every chapter
    profile = fold_profile(chapter_id, by_chapter[chapter_id])
    others = [fold_profile(c, by_chapter[c]) for c in CHAPTER_BOOKS if c != chapter_id]
    baseline = build_baseline(others)
    return FlagsOut(chapter_id=chapter_id, baseline=baseline, flags=compute_flags(profile, baseline))


@router.get("/behaviour/coverage", response_model=CoverageOut)
def get_coverage(student_id: StudentId, engine: Db) -> CoverageOut:
    """Every chapter in one call, so the home screen can draw all its progress bars at once."""
    with student_session(engine, student_id) as s:
        by_chapter = split_by_chapter(read_student_events(s, student_id))  # one read for every chapter
    profiles = [fold_profile(c, by_chapter[c]) for c in CHAPTER_BOOKS]
    return CoverageOut(chapters=[coverage_of(p) for p in profiles])
