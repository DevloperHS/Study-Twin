import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from db.config import EMBEDDING_DIM
from tests.integration.db.test_content_tables import new_concept
from tests.integration.db.test_student_tables import new_student


def vec(*hot: int) -> str:
    v = [0.0] * EMBEDDING_DIM
    for i in hot:
        v[i] = 1.0
    return "[" + ",".join(map(str, v)) + "]"


def add_note(conn, student, selected="", note="", embedding=None):
    return conn.execute(text(
        "INSERT INTO saved_notes (student_id, selected_text, note_text, embedding) "
        "VALUES (:s, :sel, :n, CAST(:e AS vector)) RETURNING id"),
        {"s": student, "sel": selected, "n": note, "e": embedding}).scalar()


def test_embedding_dimension_is_the_shared_constant():
    assert EMBEDDING_DIM == 768


def test_full_text_search_over_selection_and_note(migrated):
    with migrated.begin() as conn:
        s = new_student(conn)
        hit = add_note(conn, s, "The derivative of a composite function", "remember the inner part")
        add_note(conn, s, "Newton's second law", "force equals mass times acceleration")
        found = conn.execute(text(
            "SELECT id FROM saved_notes WHERE student_id=:s AND search_vector @@ plainto_tsquery('english', :q)"),
            {"s": s, "q": "composite derivatives"}).scalars().all()
        by_note = conn.execute(text(
            "SELECT count(*) FROM saved_notes WHERE student_id=:s AND search_vector @@ plainto_tsquery('english', 'inner')"),
            {"s": s}).scalar()
    assert found == [hit] and by_note == 1


def test_search_vector_follows_updates(migrated):
    with migrated.begin() as conn:
        s = new_student(conn)
        nid = add_note(conn, s, "alpha", "beta")
        conn.execute(text("UPDATE saved_notes SET note_text='gamma' WHERE id=:i"), {"i": nid})
        q = "SELECT count(*) FROM saved_notes WHERE id=:i AND search_vector @@ to_tsquery('english', :w)"
        assert conn.execute(text(q), {"i": nid, "w": "gamma"}).scalar() == 1
        assert conn.execute(text(q), {"i": nid, "w": "beta"}).scalar() == 0


def test_nearest_neighbour_search(migrated):
    with migrated.begin() as conn:
        s = new_student(conn)
        near = add_note(conn, s, "near", embedding=vec(0, 1))
        add_note(conn, s, "far", embedding=vec(500))
        add_note(conn, s, "no embedding yet")
        order = conn.execute(text(
            "SELECT id FROM saved_notes WHERE student_id=:s AND embedding IS NOT NULL "
            "ORDER BY embedding <=> CAST(:q AS vector) LIMIT 1"), {"s": s, "q": vec(0)}).scalar()
    assert order == near


def test_wrong_embedding_size_rejected(migrated):
    with pytest.raises(DBAPIError):
        with migrated.begin() as conn:
            add_note(conn, new_student(conn), "x", embedding="[1,2,3]")


def test_indexes_exist(migrated):
    with migrated.connect() as conn:
        defs = " ".join(conn.execute(text(
            "SELECT indexdef FROM pg_indexes WHERE tablename='saved_notes'")).scalars())
    assert "USING gin (search_vector)" in defs
    assert "USING hnsw (embedding vector_cosine_ops)" in defs


def test_note_needs_some_text_and_survives_block_removal(migrated):
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            add_note(conn, new_student(conn), "", "")
    with migrated.begin() as conn:
        s, cid = new_student(conn), new_concept(conn)
        block = conn.execute(text(
            "INSERT INTO lesson_blocks (concept_id, position, body) VALUES (:c, 1, 'b') RETURNING id"),
            {"c": cid}).scalar()
        nid = conn.execute(text(
            "INSERT INTO saved_notes (student_id, source_block_id, concept_id, selected_text) "
            "VALUES (:s, :b, :c, 'sel') RETURNING id"), {"s": s, "b": block, "c": cid}).scalar()
        conn.execute(text("DELETE FROM lesson_blocks WHERE id=:b"), {"b": block})
        assert conn.execute(text("SELECT source_block_id FROM saved_notes WHERE id=:i"), {"i": nid}).scalar() is None
