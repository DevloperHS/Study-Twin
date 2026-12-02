"""Saved notes (US-6). Sync, one short transaction per call; the AI is never called in here."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from datetime import UTC, datetime, timedelta

from sqlalchemy import Engine, func, insert, select, update
from sqlalchemy.orm import Session

from common.errors import ApiError
from content_topic.chapters import get_chapter
from content_topic.ids import chapter_uuid
from db.models import Concept, LessonBlock, Question, SavedNote, StudySession
from db.scope import scoped
from db.session import student_session
from events_audit import record_event
from events_audit.events import DoubtMarked, NoteSaved
from llm import contains_personal_data
from search.schemas import STATUS_KINDS, NoteIn, NoteKind, NoteOut, NotePatch, NoteStatus

LIST_LIMIT = 500
MAX_NOTES_PER_DAY = 200  # new notes in any 24 hours, per student
PENDING_SCAN = 200


def embed_text(selected: str, note: str) -> str:
    return f"{selected}\n{note}".strip()


def _columns():
    return (
        SavedNote.id, SavedNote.source_block_id, SavedNote.concept_id, SavedNote.selected_text,
        SavedNote.note_text, SavedNote.created_at, SavedNote.embedding.is_not(None).label("has_embedding"),
        SavedNote.kind, SavedNote.source, SavedNote.status, SavedNote.ai_generated, SavedNote.question_id,
        SavedNote.session_id, Concept.subject, Concept.chapter,
    )


def _select(student_id: uuid.UUID):
    stmt = (
        select(*_columns()).select_from(SavedNote)
        .outerjoin(Concept, Concept.id == SavedNote.concept_id)  # row-level security hides unapproved concepts
    )
    return scoped(stmt, SavedNote, student_id)


def _view(row) -> NoteOut:
    if row.has_embedding:
        status = "ready"
    elif contains_personal_data(embed_text(row.selected_text, row.note_text)):
        status = "skipped_private"
    else:
        status = "pending"
    return NoteOut(
        id=row.id, source_block_id=row.source_block_id, concept_id=row.concept_id,
        chapter_id=chapter_uuid(row.subject, row.chapter) if row.subject else None,
        kind=row.kind, source=row.source, status=row.status, ai_generated=row.ai_generated,
        question_id=row.question_id, session_id=row.session_id,
        text=row.selected_text, note=row.note_text, created_at=row.created_at,
        embedding_status=status, embedding_pending=status == "pending",
    )


def _not_found() -> ApiError:
    return ApiError(404, "not_found", "That note was not found.")


def _unknown_source() -> ApiError:
    return ApiError(422, "unknown_source", "That lesson block or concept is not available.")


def _source(session: Session, body: NoteIn) -> uuid.UUID | None:
    """The concept id for the note. Only approved content can be a source."""
    concept_id = body.concept_id
    if body.source_block_id:
        block = session.scalar(
            select(LessonBlock).where(LessonBlock.id == body.source_block_id, LessonBlock.status == "approved")
        )
        if block is None:
            raise _unknown_source()
        if concept_id and concept_id != block.concept_id:
            raise ApiError(422, "source_mismatch", "That lesson block belongs to another concept.")
        return block.concept_id
    if concept_id and not session.scalar(
        select(Concept.id).where(Concept.id == concept_id, Concept.status == "approved")
    ):
        raise _unknown_source()
    return concept_id


def _check_session(session: Session, student_id: uuid.UUID, session_id: uuid.UUID | None) -> None:
    if session_id is None:
        return
    found = session.scalar(scoped(select(StudySession.id).where(StudySession.id == session_id),
                                  StudySession, student_id))
    if found is None:
        raise ApiError(422, "unknown_session", "That study session was not found.")


def _question_concept(session: Session, question_id: uuid.UUID | None) -> uuid.UUID | None:
    """A question note points at an approved question and takes its concept. No answer key is read."""
    if question_id is None:
        return None
    concept_id = session.scalar(select(Question.concept_id).where(Question.id == question_id,
                                                                  Question.status == "approved"))
    if concept_id is None:
        raise ApiError(422, "unknown_question", "That question is not available.")
    return concept_id


def _check_daily_cap(session: Session, student_id: uuid.UUID) -> None:
    since = datetime.now(UTC) - timedelta(hours=24)
    made = session.scalar(scoped(select(func.count()).select_from(SavedNote), SavedNote, student_id)
                          .where(SavedNote.created_at >= since))
    if made >= MAX_NOTES_PER_DAY:
        raise ApiError(429, "too_many_notes", "You have saved a lot of notes today. Try again tomorrow.")


def _kind(session: Session, body: NoteIn) -> str:
    """A plain explanation saved from a formula or diagram block keeps that block's kind, as before."""
    if body.kind == "explanation" and body.source_block_id:
        block_kind = session.scalar(select(LessonBlock.kind).where(LessonBlock.id == body.source_block_id))
        if block_kind in ("formula", "diagram"):
            return block_kind
    return body.kind


def create_note(engine: Engine, student_id: uuid.UUID, body: NoteIn) -> NoteOut:
    with student_session(engine, student_id) as session:
        concept_id = _source(session, body)
        question_concept = _question_concept(session, body.question_id)
        concept_id = concept_id or question_concept
        _check_session(session, student_id, body.session_id)
        if body.kind == "question":  # one note per student and question: saving it again returns the first one
            existing = session.scalar(scoped(select(SavedNote.id), SavedNote, student_id)
                                      .where(SavedNote.kind == "question", SavedNote.question_id == body.question_id))
            if existing is not None:
                return _view(session.execute(_select(student_id).where(SavedNote.id == existing)).one())
        _check_daily_cap(session, student_id)
        kind = _kind(session, body)
        note_id = session.scalar(
            insert(SavedNote).returning(SavedNote.id).values(
                student_id=student_id, source_block_id=body.source_block_id, concept_id=concept_id,
                selected_text=body.text, note_text=body.note, kind=kind, source=body.source,
                status=body.status, ai_generated=body.ai_generated, question_id=body.question_id,
                session_id=body.session_id,
            )
        )
        # No note id in the details: a uuid ending in 12 digits reads as a phone number to the privacy guard.
        record_event(session, student_id, NoteSaved(type="note_saved", concept_id=concept_id,
                                                    session_id=body.session_id, details={"kind": kind}))
        if kind == "doubt":  # ids and counts only: the selected line is never put in an event
            record_event(session, student_id, DoubtMarked(
                type="doubt_marked", concept_id=concept_id, session_id=body.session_id,
                details={"source": body.source}))
        return _view(session.execute(_select(student_id).where(SavedNote.id == note_id)).one())


def get_note(engine: Engine, student_id: uuid.UUID, note_id: uuid.UUID) -> NoteOut:
    with student_session(engine, student_id) as session:
        row = session.execute(_select(student_id).where(SavedNote.id == note_id)).one_or_none()
    if row is None:
        raise _not_found()
    return _view(row)


def list_notes(
    engine: Engine, student_id: uuid.UUID, *, chapter_id: uuid.UUID | None = None,
    concept_id: uuid.UUID | None = None, kind: NoteKind | None = None, status: NoteStatus | None = None,
    session_id: uuid.UUID | None = None,
) -> list[NoteOut]:
    with student_session(engine, student_id) as session:
        stmt = _select(student_id)
        if kind:
            stmt = stmt.where(SavedNote.kind == kind)
        if status:
            stmt = stmt.where(SavedNote.status == status)
        if session_id:
            stmt = stmt.where(SavedNote.session_id == session_id)
        if concept_id:
            stmt = stmt.where(SavedNote.concept_id == concept_id)
        if chapter_id:
            chapter = get_chapter(session, chapter_id)
            if chapter is None:
                return []
            stmt = stmt.where(Concept.subject == chapter.subject, Concept.chapter == chapter.slug)
        rows = session.execute(stmt.order_by(SavedNote.created_at.desc(), SavedNote.id).limit(LIST_LIMIT)).all()
    return [_view(r) for r in rows]


def edit_note(engine: Engine, student_id: uuid.UUID, note_id: uuid.UUID, patch: NotePatch) -> NoteOut:
    """Changes the text and drops the old vector in the same statement: a stale vector never survives."""
    values: dict = {}
    if patch.text is not None or patch.note is not None:
        values["embedding"] = None  # the words changed; a status change alone keeps the vector
    if patch.text is not None:
        values["selected_text"] = patch.text
    if patch.note is not None:
        values["note_text"] = patch.note
    if patch.status is not None:
        values["status"] = patch.status
    with student_session(engine, student_id) as session:
        stmt = scoped(update(SavedNote), SavedNote, student_id).where(SavedNote.id == note_id)
        if patch.status is not None:
            stmt = stmt.where(SavedNote.kind.in_(STATUS_KINDS))
        found = session.scalar(stmt.values(**values).returning(SavedNote.id))
        if found is None:
            exists = session.scalar(scoped(select(SavedNote.id), SavedNote, student_id).where(SavedNote.id == note_id))
            if exists is not None:  # it is there, but is not a doubt or a question
                raise ApiError(422, "no_status", "Only doubt and question notes have a status.")
            raise _not_found()
        return _view(session.execute(_select(student_id).where(SavedNote.id == note_id)).one())


def delete_note(engine: Engine, student_id: uuid.UUID, note_id: uuid.UUID) -> None:
    with student_session(engine, student_id) as session:
        deleted = session.scalar(
            scoped(SavedNote.__table__.delete(), SavedNote, student_id)
            .where(SavedNote.id == note_id).returning(SavedNote.id)
        )
    if deleted is None:
        raise _not_found()


@dataclass(frozen=True, slots=True)
class PendingNote:
    id: uuid.UUID
    selected_text: str
    note_text: str

    @property
    def text(self) -> str:
        return embed_text(self.selected_text, self.note_text)


def pending_notes(engine: Engine, student_id: uuid.UUID, limit: int) -> list[PendingNote]:
    """Newest notes without a vector. Notes with personal data are skipped: they are never embedded,
    so they must not use up the batch."""
    stmt = scoped(select(SavedNote.id, SavedNote.selected_text, SavedNote.note_text), SavedNote, student_id)
    stmt = stmt.where(SavedNote.embedding.is_(None)).order_by(SavedNote.created_at.desc()).limit(PENDING_SCAN)
    with student_session(engine, student_id) as session:
        rows = [PendingNote(*r) for r in session.execute(stmt)]
    return [n for n in rows if not contains_personal_data(n.text)][:limit]


def set_embeddings(engine: Engine, student_id: uuid.UUID, vectors: dict[PendingNote, list[float]]) -> int:
    """Store each vector only if its note still has the text it was made from (an edit may have won the race)."""
    stored = 0
    with student_session(engine, student_id) as session:
        for note, vector in vectors.items():
            stmt = scoped(update(SavedNote), SavedNote, student_id).where(
                SavedNote.id == note.id, SavedNote.selected_text == note.selected_text,
                SavedNote.note_text == note.note_text,
            )
            stored += session.execute(stmt.values(embedding=vector)).rowcount
    return stored
