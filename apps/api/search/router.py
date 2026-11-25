"""Notes and search for students.

Mount with `app.include_router(router, dependencies=[Depends(require_consent)])`. The student id comes
only from the token. Database work runs in short sync transactions on a worker thread; the embedding
call runs between them, so no transaction is open while the AI is called.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy import Engine
from starlette.concurrency import run_in_threadpool

from common.auth import current_student_id, get_engine
from search import notes
from search.deps import get_embedder
from search.embedding import Embedder
from search.schemas import NoteIn, NoteList, NoteOut, NotePatch

router = APIRouter(prefix="/api/v1")


async def _embed_note(engine: Engine, embedder: Embedder, student_id: uuid.UUID, note: NoteOut) -> NoteOut:
    """Try to give the note a vector. On any failure the note stays pending: saving never waits on the AI."""
    pending = notes.PendingNote(note.id, note.text, note.note)
    [vector] = await embedder.embed([pending.text], student_id, purpose="note")
    if vector is None:
        return note
    await run_in_threadpool(notes.set_embeddings, engine, student_id, {pending: vector})
    return await run_in_threadpool(notes.get_note, engine, student_id, note.id)


@router.post("/notes", status_code=201, response_model=NoteOut)
async def save_note(
    body: NoteIn,
    student_id: uuid.UUID = Depends(current_student_id),
    engine: Engine = Depends(get_engine),
    embedder: Embedder = Depends(get_embedder),
):
    note = await run_in_threadpool(notes.create_note, engine, student_id, body)
    return await _embed_note(engine, embedder, student_id, note)


@router.get("/notes", response_model=NoteList)
def list_notes(
    chapter_id: uuid.UUID | None = None,
    concept_id: uuid.UUID | None = None,
    student_id: uuid.UUID = Depends(current_student_id),
    engine: Engine = Depends(get_engine),
):
    return NoteList(notes=notes.list_notes(engine, student_id, chapter_id=chapter_id, concept_id=concept_id))


@router.get("/notes/{note_id}", response_model=NoteOut)
def get_note(
    note_id: uuid.UUID, student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)
):
    return notes.get_note(engine, student_id, note_id)


@router.patch("/notes/{note_id}", response_model=NoteOut)
async def edit_note(
    note_id: uuid.UUID,
    body: NotePatch,
    student_id: uuid.UUID = Depends(current_student_id),
    engine: Engine = Depends(get_engine),
    embedder: Embedder = Depends(get_embedder),
):
    note = await run_in_threadpool(notes.edit_note, engine, student_id, note_id, body)
    return await _embed_note(engine, embedder, student_id, note)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(
    note_id: uuid.UUID, student_id: uuid.UUID = Depends(current_student_id), engine: Engine = Depends(get_engine)
):
    notes.delete_note(engine, student_id, note_id)
    return Response(status_code=204)
