import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

OPTIONS4 = '[{"id":"a","text":"1"},{"id":"b","text":"2"},{"id":"c","text":"3"},{"id":"d","text":"4"}]'
OPTIONS5 = '[{"id":"a","text":"1"},{"id":"b","text":"2"},{"id":"c","text":"3"},{"id":"d","text":"4"},{"id":"e","text":"5"}]'


def new_concept(conn, status="draft", **over) -> uuid.UUID:
    cid = uuid.uuid4()
    row = {"id": cid, "slug": f"c-{cid}", "status": status, "approved_by": None,
           "sources": '[{"title":"NCERT"}]', "difficulty": 2, **over}
    conn.execute(text(
        "INSERT INTO concepts (id, slug, subject, chapter, name, difficulty, sources, status, approved_by) "
        "VALUES (:id, :slug, 'maths', 'derivatives', 'Chain Rule', :difficulty, "
        "CAST(:sources AS jsonb), :status, :approved_by)"), row)
    return cid


def new_question(conn, concept_id, purpose="A", kind="mcq", options=OPTIONS4, **over) -> uuid.UUID:
    qid = uuid.uuid4()
    row = {"id": qid, "cid": concept_id, "purpose": purpose, "kind": kind, "options": options,
           "status": "draft", "approved_by": None, "version": 1, **over}
    conn.execute(text(
        "INSERT INTO questions (id, concept_id, purpose, kind, stem, options, version, status, approved_by) "
        "VALUES (:id, :cid, :purpose, :kind, 'stem', CAST(:options AS jsonb), :version, :status, :approved_by)"),
        row)
    return qid


def rejected(migrated, fn):
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            fn(conn)


def test_status_values(migrated):
    with migrated.begin() as conn:
        for status, who in [("draft", None), ("checks_passed", None), ("approved", "reviewer-1"), ("pulled", None)]:
            new_concept(conn, status, approved_by=who)
    rejected(migrated, lambda c: new_concept(c, "live"))


def test_only_a_named_person_can_approve(migrated):
    rejected(migrated, lambda c: new_concept(c, "approved", approved_by=None))
    with migrated.begin() as conn:
        cid = new_concept(conn)
        new_question(conn, cid, status="approved", approved_by="reviewer-1")
    with pytest.raises(IntegrityError):
        with migrated.begin() as conn:
            new_question(conn, new_concept(conn), status="approved", approved_by=None)


def test_approved_concept_needs_sources(migrated):
    rejected(migrated, lambda c: new_concept(c, "approved", approved_by="r", sources="[]"))
    with migrated.begin() as conn:
        new_concept(conn, "draft", sources="[]")


def test_concept_difficulty_range(migrated):
    rejected(migrated, lambda c: new_concept(c, difficulty=0))
    rejected(migrated, lambda c: new_concept(c, difficulty=6))


def test_question_shape(migrated):
    with migrated.begin() as conn:
        cid = new_concept(conn)
        new_question(conn, cid, "A", "mcq", OPTIONS4)
        new_question(conn, cid, "B", "msq", OPTIONS5)
        new_question(conn, cid, "C", "msq", OPTIONS5)
        cid2 = new_concept(conn)
    rejected(migrated, lambda c: new_question(c, cid2, "A", "mcq", OPTIONS5))
    rejected(migrated, lambda c: new_question(c, cid2, "B", "msq", OPTIONS4))
    rejected(migrated, lambda c: new_question(c, cid2, "B", "mcq", OPTIONS4))
    rejected(migrated, lambda c: new_question(c, cid2, "D", "mcq", OPTIONS4))


def test_question_version_unique_per_concept_and_purpose(migrated):
    with migrated.begin() as conn:
        cid = new_concept(conn)
        new_question(conn, cid, version=1)
        new_question(conn, cid, version=2)
    rejected(migrated, lambda c: new_question(c, cid, version=2))
    rejected(migrated, lambda c: new_question(c, cid, version=0))


def test_answer_key_is_a_separate_table_and_cascades(migrated):
    with migrated.begin() as conn:
        qid = new_question(conn, new_concept(conn))
        conn.execute(text(
            "INSERT INTO answer_keys (question_id, correct_option_ids, option_beliefs) "
            "VALUES (:q, '[\"a\"]', '{\"b\":\"chain-rule-adds\"}')"), {"q": qid})
    with migrated.connect() as conn:
        cols = conn.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name='questions'")).scalars().all()
    assert not {"correct_option_ids", "option_beliefs", "answer"} & set(cols)
    with migrated.begin() as conn:
        conn.execute(text("DELETE FROM questions WHERE id=:q"), {"q": qid})
        assert conn.execute(text("SELECT count(*) FROM answer_keys WHERE question_id=:q"), {"q": qid}).scalar() == 0
    rejected(migrated, lambda c: c.execute(text(
        "INSERT INTO answer_keys (question_id, correct_option_ids) VALUES (:q, '[]')"),
        {"q": new_question(c, new_concept(c))}))


def test_edges_reject_self_loops_and_duplicates(migrated):
    with migrated.begin() as conn:
        a, b = new_concept(conn), new_concept(conn)
        conn.execute(text("INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:c, :p)"), {"c": a, "p": b})
    rejected(migrated, lambda c: c.execute(text(
        "INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:c, :p)"), {"c": a, "p": b}))
    rejected(migrated, lambda c: c.execute(text(
        "INSERT INTO concept_edges (concept_id, prerequisite_id) VALUES (:c, :c)"), {"c": a}))


def test_lesson_block_position_unique_and_status(migrated):
    def block(c, cid, pos, status="draft", who=None):
        c.execute(text(
            "INSERT INTO lesson_blocks (concept_id, position, kind, body, status, approved_by) "
            "VALUES (:c, :p, 'text', 'body', :s, :w)"), {"c": cid, "p": pos, "s": status, "w": who})
    with migrated.begin() as conn:
        cid = new_concept(conn)
        block(conn, cid, 1)
    rejected(migrated, lambda c: block(c, cid, 1))
    rejected(migrated, lambda c: block(c, cid, 2, "approved", None))


def test_explanation_cache_is_keyed_by_block_version_level_variant(migrated):
    def cache(c, block_id, version, level="standard", variant="default"):
        c.execute(text(
            "INSERT INTO explanation_cache (concept_id, block_id, block_version, level, variant, body, model) "
            "VALUES (:cid, :b, :v, :l, :var, 'text', 'm')"),
            {"cid": cid, "b": block_id, "v": version, "l": level, "var": variant})
    with migrated.begin() as conn:
        cid = new_concept(conn)
        block_id = conn.execute(text(
            "INSERT INTO lesson_blocks (concept_id, position, kind, body) VALUES (:c, 1, 'text', 'b') RETURNING id"),
            {"c": cid}).scalar()
        cache(conn, block_id, 1)
        cache(conn, block_id, 1, variant="simpler")
        cache(conn, block_id, 2)
    rejected(migrated, lambda c: cache(c, block_id, 1))
    rejected(migrated, lambda c: cache(c, block_id, 1, level="expert"))
