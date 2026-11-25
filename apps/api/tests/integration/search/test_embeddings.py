"""Embedding notes: on save, on edit, later through reindex_pending, and never private text.

Tests marked `gemini` call the real embedding model: a handful of calls in total, batched where possible.
By default the app's embedder points at a dead local port (see conftest), a real failure path.
"""

import asyncio
import uuid

import pytest
from sqlalchemy import text

from llm import EMBED_DIM, InMemoryAICallSink, LimitGate, Limits
from search import Embedder
from search.reindex import reindex_pending
from tests.integration.search.conftest import OFFLINE


def vector_state(owner_engine, note_id) -> tuple[bool, int | None, str | None]:
    """(has a vector, its size, the vector as text) read from outside row-level security."""
    with owner_engine.connect() as conn:
        row = conn.execute(
            text("SELECT embedding IS NOT NULL, vector_dims(embedding), embedding::text "
                 "FROM saved_notes WHERE id = :i"),
            {"i": note_id},
        ).one()
    return tuple(row)


def put_vector(owner_engine, note_id, value: float = 0.5) -> None:
    vec = "[" + ",".join([str(value)] * EMBED_DIM) + "]"
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE saved_notes SET embedding = CAST(:v AS vector) WHERE id = :i"),
                     {"v": vec, "i": note_id})


def test_editing_a_note_drops_its_old_vector_even_when_the_ai_is_down(student, owner_engine):
    note = student.save_note("derivative as slope")
    put_vector(owner_engine, note["id"])
    assert student.get(f"/notes/{note['id']}").json()["embedding_status"] == "ready"

    edited = student.patch(f"/notes/{note['id']}", {"text": "derivative as rate of change"}).json()

    assert edited["embedding_status"] == "pending"  # never a vector of the old text
    assert vector_state(owner_engine, edited["id"])[0] is False


def test_reindex_with_the_ai_down_changes_nothing_and_does_not_raise(student, app_engine, embedders):
    note = student.save_note("waiting for the AI")
    assert asyncio.run(reindex_pending(app_engine, student.id, 5, embedders["current"])) == 0
    assert student.get(f"/notes/{note['id']}").json()["embedding_status"] == "pending"


def test_reindex_for_a_student_with_no_notes_does_nothing(app_engine, embedders):
    assert asyncio.run(reindex_pending(app_engine, uuid.uuid4(), 5, embedders["current"])) == 0


def test_a_rate_limited_ai_never_blocks_saving_or_searching(student, owner_engine, embedders):
    sink = InMemoryAICallSink()
    embedders["current"] = Embedder(OFFLINE, sink=sink, gate=LimitGate(limits=Limits(requests_per_minute=0)))
    note = student.save_note("saved while the limit is hit")
    assert note["embedding_status"] == "pending"
    put_vector(owner_engine, note["id"])
    found = student.search("limit")
    assert (found["mode"], found["results"][0]["id"]) == ("keyword_only", note["id"])
    assert sink.records == []  # the limit stopped every call before it left


def test_a_note_with_an_email_is_kept_for_keyword_search_only(student):
    note = student.save_note("ask sir at teacher.name@example.com about limits")
    assert note["embedding_status"] == "skipped_private"
    assert note["embedding_pending"] is False


@pytest.mark.gemini
def test_save_embeds_and_edit_embeds_again(student, owner_engine, gemini):
    gemini.use()
    note = student.save_note("The derivative measures how fast a function changes at a point.")
    assert note["embedding_status"] == "ready"
    has, dims, first = vector_state(owner_engine, note["id"])
    assert has and dims == EMBED_DIM

    edited = student.patch(f"/notes/{note['id']}", {"text": "Photosynthesis turns light into sugar in leaves."}).json()

    assert edited["embedding_status"] == "ready"
    assert vector_state(owner_engine, note["id"])[2] != first  # a new vector for the new text
    assert [r.outcome for r in gemini.sink.records] == ["ok", "ok"]  # one real call per save and per edit


@pytest.mark.gemini
def test_reindex_pending_fills_vectors_later_in_one_call_and_skips_private_notes(
    student, app_engine, owner_engine, gemini
):
    # Saved while the AI was unreachable (the default), so all three wait.
    private = student.save_note("my number is 98765 43210, ring me")
    first = student.save_note("Newton's second law links force, mass and acceleration.")
    second = student.save_note("Velocity is the rate of change of displacement.")
    assert [first["embedding_status"], second["embedding_status"]] == ["pending", "pending"]
    assert private["embedding_status"] == "skipped_private"

    # limit=2: the private note must not use up a slot.
    done = asyncio.run(reindex_pending(app_engine, student.id, 2, gemini.embedder))

    assert done == 2
    assert vector_state(owner_engine, first["id"])[:2] == (True, EMBED_DIM)
    assert vector_state(owner_engine, second["id"])[0] is True
    assert vector_state(owner_engine, private["id"])[0] is False
    assert len(gemini.sink.records) == 1  # both notes went in one batch
    assert student.get(f"/notes/{first['id']}").json()["embedding_status"] == "ready"
