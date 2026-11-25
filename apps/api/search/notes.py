"""Saved notes (US-6). Sync, one short transaction per call; the AI is never called in here."""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import Engine, insert, select, update
from sqlalchemy.orm import Session

from common.errors import ApiError
from content_topic.chapters import get_chapter
from content_topic.ids import chapter_uuid
from db.models import Concept, LessonBlock, SavedNote
from db.scope import scoped
from db.session import student_session
from events_audit import record_event
from events_audit.events import NoteSaved
from llm import contains_personal_data
from search.schemas import NoteIn, NoteOut, NotePatch

BLOCK_KIND_TO_NOTE_KIND = {"formula": "formula", "diagram": "diagram"}
LIST_LIMIT = 500
PENDING_SCAN = 200


def embed_text(selected: str, note: str) -> str:
    return f"{selected}\n{note}".strip()


def _columns():
    return (
        SavedNote.id, SavedNote.source_block_id, SavedNote.concept_id, SavedNote.selected_text,
        SavedNote.note_text, SavedNote.created_at, SavedNote.embedding.is_not(None).label("has_embedding"),
        Concept.subject, Concept.chapter, LessonBlock.kind.label("block_kind"),
    )


def _select(student_id: uuid.UUID):
    stmt = (
        select(*_columns()).select_from(SavedNote)
        .outerjoin(Concept, Concept.id == SavedNote.concept_id)  # row-level security hides unapproved concepts
        .outerjoin(LessonBlock, LessonBlock.id == SavedNote.source_block_id)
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
        kind=BLOCK_KIND_TO_NOTE_KIND.get(row.block_kind, "explanation"),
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


def create_note(engine: Engine, student_id: uuid.UUID, body: NoteIn) -> NoteOut:
    with student_session(engine, student_id) as session:
        concept_id = _source(session, body)
        note_id = session.scalar(
            insert(SavedNote).returning(SavedNote.id).values(
                student_id=student_id, source_block_id=body.source_block_id, concept_id=concept_id,
                selected_text=body.text, note_text=body.note,
            )
        )
        # No note id in the details: a uuid ending in 12 digits reads as a phone number to the privacy guard.
        record_event(session, student_id, NoteSaved(type="note_saved", concept_id=concept_id,
                                                    details={"kind": body.kind}))
        return _view(session.execute(_select(student_id).where(SavedNote.id == note_id)).one())


def get_note(engine: Engine, student_id: uuid.UUID, note_id: uuid.UUID) -> NoteOut:
    with student_session(engine, student_id) as session:
        row = session.execute(_select(student_id).where(SavedNote.id == note_id)).one_or_none()
    if row is None:
        raise _not_found()
    return _view(row)


def list_notes(
    engine: Engine, student_id: uuid.UUID, *, chapter_id: uuid.UUID | None = None,
    concept_id: uuid.UUID | None = None,
) -> list[NoteOut]:
    with student_session(engine, student_id) as session:
        stmt = _select(student_id)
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
    values = {"embedding": None}
    if patch.text is not None:
        values["selected_text"] = patch.text
    if patch.note is not None:
        values["note_text"] = patch.note
    with student_session(engine, student_id) as session:
        found = session.scalar(scoped(update(SavedNote), SavedNote, student_id)
                               .where(SavedNote.id == note_id).values(**values).returning(SavedNote.id))
        if found is None:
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
