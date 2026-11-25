"""Embed notes that were saved while the AI was unavailable (called when search runs)."""

from __future__ import annotations

import uuid

from sqlalchemy import Engine
from starlette.concurrency import run_in_threadpool

from search import notes
from search.embedding import Embedder


async def reindex_pending(engine: Engine, student_id: uuid.UUID, limit: int, embedder: Embedder) -> int:
    """Give up to `limit` waiting notes a vector, in one embedding call. Returns how many got one.

    Takes the engine, not an open session: read, embed and write are three short transactions, so none
    stays open during the AI call. Any failure leaves the notes pending for next time.
    """
    pending = await run_in_threadpool(notes.pending_notes, engine, student_id, limit)
    if not pending:
        return 0
    vectors = await embedder.embed([n.text for n in pending], student_id, purpose="reindex")
    ready = {n: v for n, v in zip(pending, vectors, strict=True) if v is not None}
    if not ready:
        return 0
    return await run_in_threadpool(notes.set_embeddings, engine, student_id, ready)
