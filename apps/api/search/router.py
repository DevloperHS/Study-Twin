"""Notes and search for students.

Mount with `app.include_router(router, dependencies=[Depends(require_consent)])`. The student id comes
only from the token. Database work runs in short sync transactions on a worker thread; the embedding
call runs between them, so no transaction is open while the AI is called.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import PlainTextResponse
from sqlalchemy import Engine
from starlette.concurrency import run_in_threadpool

from common.auth import current_student_id, get_engine
from search import notes, query, shortnote
from search.deps import get_embedder
from search.embedding import Embedder
from search.reindex import reindex_pending
from search.schemas import NoteIn, NoteKind, NoteList, NoteOut, NotePatch, NoteStatus, ResultType, SearchResponse, ShortNote

router = APIRouter(prefix="/api/v1")

StudentId = Annotated[uuid.UUID, Depends(current_student_id)]
Db = Annotated[Engine, Depends(get_engine)]
Ai = Annotated[Embedder, Depends(get_embedder)]

REINDEX_BATCH = 10
KEYWORD_ONLY_NOTICE = "Meaning-based search is not available right now, so these are keyword matches only."


async def _embed_note(engine: Engine, embedder: Embedder, student_id: uuid.UUID, note: NoteOut) -> NoteOut:
    """Try to give the note a vector. On any failure the note stays pending: saving never waits on the AI."""
    pending = notes.PendingNote(note.id, note.text, note.note)
    [vector] = await embedder.embed([pending.text], student_id, purpose="note")
    if vector is None:
        return note
    await run_in_threadpool(notes.set_embeddings, engine, student_id, {pending: vector})
    return await run_in_threadpool(notes.get_note, engine, student_id, note.id)


@router.post("/notes", status_code=201, response_model=NoteOut)
async def save_note(body: NoteIn, student_id: StudentId, engine: Db, embedder: Ai):
    note = await run_in_threadpool(notes.create_note, engine, student_id, body)
    return await _embed_note(engine, embedder, student_id, note)


@router.get("/notes", response_model=NoteList)
def list_notes(
    student_id: StudentId, engine: Db, chapter_id: uuid.UUID | None = None, concept_id: uuid.UUID | None = None,
    kind: NoteKind | None = None, status: NoteStatus | None = None, session_id: uuid.UUID | None = None,
):
    return NoteList(notes=notes.list_notes(engine, student_id, chapter_id=chapter_id, concept_id=concept_id,
                                           kind=kind, status=status, session_id=session_id))


@router.get("/notes/{note_id}", response_model=NoteOut)
def get_note(note_id: uuid.UUID, student_id: StudentId, engine: Db):
    return notes.get_note(engine, student_id, note_id)


@router.patch("/notes/{note_id}", response_model=NoteOut)
async def edit_note(note_id: uuid.UUID, body: NotePatch, student_id: StudentId, engine: Db, embedder: Ai):
    note = await run_in_threadpool(notes.edit_note, engine, student_id, note_id, body)
    return await _embed_note(engine, embedder, student_id, note)


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(note_id: uuid.UUID, student_id: StudentId, engine: Db):
    notes.delete_note(engine, student_id, note_id)
    return Response(status_code=204)


@router.get("/search", response_model=SearchResponse)
async def search(
    q: Annotated[str, Query(min_length=1, max_length=200)],
    student_id: StudentId,
    engine: Db,
    embedder: Ai,
    subject: Annotated[str | None, Query(max_length=50)] = None,
    chapter_id: uuid.UUID | None = None,
    type_: Annotated[ResultType | None, Query(alias="type")] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
):
    """Keywords always; meaning too when the query can be embedded. The AI is only asked when the
    student has notes with vectors (or notes waiting for one), so a student with none costs no quota."""
    vector = None
    notice = None
    if query.searches_notes(type_):
        await reindex_pending(engine, student_id, REINDEX_BATCH, embedder)
        if await run_in_threadpool(query.has_embedded_notes, engine, student_id):
            [vector] = await embedder.embed([q], student_id, purpose="search_query")
            notice = None if vector else KEYWORD_ONLY_NOTICE
    results = await run_in_threadpool(
        lambda: query.search(engine, student_id, q, subject=subject, chapter_id=chapter_id, type_=type_,
                             limit=limit, query_vector=vector)
    )
    return SearchResponse(query=q, mode="hybrid" if vector else "keyword_only", notice=notice, results=results)


@router.get("/sessions/{session_id}/short-note", response_model=ShortNote,
            responses={200: {"content": {"text/markdown": {}}}})
def get_short_note(
    session_id: uuid.UUID, student_id: StudentId, engine: Db,
    format: Annotated[Literal["json", "markdown"], Query()] = "json",
):
    """One session's digest, from its events and notes by plain code (no AI). 404 for anyone else's session."""
    digest = shortnote.short_note(engine, student_id, session_id, fmt=format)
    if format == "markdown":
        return PlainTextResponse(shortnote.to_markdown(digest), media_type="text/markdown; charset=utf-8")
    return digest
