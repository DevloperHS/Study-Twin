"""Struggled questions saved into the student's notes by themselves, so nothing is lost if they forget.

Called by the assessment component inside the transaction that records an answer or a skip, so the note and
the attempt stand or fall together. The note holds the question the student saw (its stem), never an answer
key. One note per student and question: a second struggle reopens it instead of making another.

A question counts as struggled when the student skipped it, got it wrong for the second time, or took
SLOW_MS or longer. (The app has no hint button yet; when it does, a used hint becomes a fourth reason here.)
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from db.models import Attempt, Question, SavedNote, StudySession
from db.scope import scoped

SLOW_MS = 120_000
WRONG_LIMIT = 2


def struggled(*, skipped: bool, wrong_count: int, response_ms: int | None) -> bool:
    return skipped or wrong_count >= WRONG_LIMIT or (response_ms is not None and response_ms >= SLOW_MS)


def _open_session_id(session: Session, student_id: uuid.UUID) -> uuid.UUID | None:
    """The student's running study session, if there is one: the short note of that session lists the question."""
    return session.scalar(
        scoped(select(StudySession.id), StudySession, student_id)
        .where(StudySession.status.in_(("active", "paused"))).order_by(StudySession.started_at.desc()).limit(1))


QUIZ_AFTER_SESSION = timedelta(hours=2)


def _quiz_session_id(session: Session, student_id: uuid.UUID) -> uuid.UUID | None:
    """The session a chapter-quiz note belongs to: the running one, else the study session that just ended (the quiz comes
    right after it, once its short note was shown), so the short note after the quiz lists these questions."""
    running = _open_session_id(session, student_id)
    if running is not None:
        return running
    return session.scalar(
        scoped(select(StudySession.id), StudySession, student_id)
        .where(StudySession.ended_at.is_not(None), StudySession.ended_at >= datetime.now(UTC) - QUIZ_AFTER_SESSION)
        .order_by(StudySession.ended_at.desc()).limit(1))


def after_answer(session: Session, student_id: uuid.UUID, question_id: uuid.UUID, *, correct: bool,
                 response_ms: int | None) -> None:
    """Right after an answer is recorded: save a struggled question, or mark the saved one solved."""
    if correct:
        resolve(session, student_id, question_id)
        if response_ms is None or response_ms < SLOW_MS:
            return
    wrong = session.scalar(scoped(select(func.count()).select_from(Attempt), Attempt, student_id)
                           .where(Attempt.question_id == question_id, Attempt.is_correct.is_(False))) or 0
    if struggled(skipped=False, wrong_count=wrong, response_ms=response_ms):
        save(session, student_id, question_id, source="quiz")


def after_skip(session: Session, student_id: uuid.UUID, question_id: uuid.UUID) -> None:
    save(session, student_id, question_id, source="quiz")


def save(session: Session, student_id: uuid.UUID, question_id: uuid.UUID, *, source: str) -> None:
    question = session.execute(select(Question.concept_id, Question.stem).where(Question.id == question_id)).one_or_none()
    if question is None:
        return
    stmt = pg_insert(SavedNote).values(
        student_id=student_id, concept_id=question.concept_id, selected_text=question.stem, note_text="",
        kind="question", source=source, status="open", ai_generated=False, question_id=question_id,
        session_id=_open_session_id(session, student_id),
    ).on_conflict_do_update(
        index_elements=["student_id", "question_id"], index_where=text("kind = 'question' AND question_id IS NOT NULL"),
        set_={"status": "open"},  # struggled again: it is open again, still the one note
    )
    session.execute(stmt)


def after_quiz_answer(session: Session, student_id: uuid.UUID, *, chapter_id: str, question_id: str, stem: str | None,
                      correct: bool, answer_ms: int, wrong_count: int) -> None:
    """Right after a chapter-quiz answer was recorded as an event. The quiz is graded on the phone, so `correct` is the
    phone's word: it only decides what goes in the notes, never a score or a state. `wrong_count` already includes this
    answer. The note holds the question as the student saw it (the app's own text)."""
    key = f"{chapter_id}/{question_id}"
    if correct:
        _resolve_quiz(session, student_id, key)
    # A right answer is only a struggle when it was very slow; old wrong answers must not reopen a note just solved.
    if not struggled(skipped=False, wrong_count=0 if correct else wrong_count, response_ms=answer_ms) or not stem or not stem.strip():
        return
    sid = _quiz_session_id(session, student_id)
    session.execute(pg_insert(SavedNote).values(
        student_id=student_id, selected_text=stem.strip(), note_text="", kind="question", source="quiz", status="open",
        ai_generated=False, quiz_key=key, session_id=sid,
    ).on_conflict_do_update(
        index_elements=["student_id", "quiz_key"], index_where=text("kind = 'question' AND quiz_key IS NOT NULL"),
        set_={"status": "open", **({"session_id": sid} if sid else {})},  # struggled again: it moves to the latest session
    ))


def _resolve_quiz(session: Session, student_id: uuid.UUID, key: str) -> None:
    session.execute(scoped(update(SavedNote), SavedNote, student_id).where(
        SavedNote.kind == "question", SavedNote.quiz_key == key, SavedNote.status == "open").values(status="resolved"))


def resolve(session: Session, student_id: uuid.UUID, question_id: uuid.UUID) -> None:
    session.execute(scoped(update(SavedNote), SavedNote, student_id).where(
        SavedNote.kind == "question", SavedNote.question_id == question_id, SavedNote.status == "open"
    ).values(status="resolved"))
