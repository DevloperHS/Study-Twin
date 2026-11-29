import dataclasses
import inspect
import uuid

import pytest
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from db import content, grading, models
from tests.integration.db.test_content_tables import OPTIONS4, OPTIONS5, new_concept, new_question

KEY_FIELDS = {"correct_option_ids", "option_beliefs", "numeric_key", "explanation", "answer", "key"}


@pytest.fixture
def seeded(migrated):
    with migrated.begin() as conn:
        cid = new_concept(conn, "approved", approved_by="reviewer-1")
        approved = new_question(conn, cid, "A", "mcq", OPTIONS4, status="approved", approved_by="reviewer-1")
        draft = new_question(conn, cid, "B", "msq", OPTIONS5)
        pulled = new_question(conn, cid, "C", "msq", OPTIONS5, status="pulled")
        for q in (approved, draft, pulled):
            conn.execute(text(
                "INSERT INTO answer_keys (question_id, correct_option_ids, option_beliefs, explanation) "
                "VALUES (:q, '[\"a\"]', '{\"b\": \"wrong-belief\"}', 'because')"), {"q": q})
        conn.execute(text(
            "INSERT INTO lesson_blocks (concept_id, position, body, status, approved_by) VALUES "
            "(:c, 1, 'shown', 'approved', 'r'), (:c, 2, 'hidden', 'draft', NULL)"), {"c": cid})
    return {"concept": cid, "approved": approved, "draft": draft, "pulled": pulled}


def test_question_reads_return_only_approved_and_no_key(migrated, seeded):
    with Session(migrated) as s:
        questions = content.list_approved_questions(s, seeded["concept"])
        assert [q.id for q in questions] == [seeded["approved"]]
        assert content.get_approved_question(s, seeded["draft"]) is None
        assert content.get_approved_question(s, seeded["pulled"]) is None
        view = content.get_approved_question(s, seeded["approved"])
    assert view is not None and len(view.options) == 4
    for obj in (view, view.options[0]):
        assert not KEY_FIELDS & {f.name for f in dataclasses.fields(obj)}
    assert "belief" not in repr(view)


def test_lesson_blocks_only_approved(migrated, seeded):
    with Session(migrated) as s:
        blocks = content.list_approved_lesson_blocks(s, seeded["concept"])
    assert [b.body for b in blocks] == ["shown"]


def test_question_reads_never_touch_answer_keys(migrated, seeded):
    statements: list[str] = []

    @event.listens_for(migrated, "before_cursor_execute")
    def capture(conn, cursor, statement, *args):
        statements.append(statement)

    try:
        with Session(migrated) as s:
            content.list_approved_questions(s, seeded["concept"])
            content.get_approved_question(s, seeded["approved"])
            content.list_approved_lesson_blocks(s, seeded["concept"])
            content.get_approved_concept(s, seeded["concept"])
            content.list_prerequisite_ids(s, seeded["concept"])
    finally:
        event.remove(migrated, "before_cursor_execute", capture)
    assert statements and not any("answer_keys" in st for st in statements)


def test_answer_key_is_reachable_only_through_grading(migrated, seeded):
    assert "answerkey" not in inspect.getsource(content).lower().replace("_", "")
    assert models.Question.__mapper__.relationships.keys() == []
    assert models.AnswerKey.__mapper__.relationships.keys() == []
    with Session(migrated) as s:
        key = grading.get_answer_key(s, seeded["approved"])
        assert key is not None
        assert key.correct_option_ids == frozenset({"a"})
        assert key.option_beliefs == {"b": "wrong-belief"}
        assert grading.get_answer_key(s, uuid.uuid4()) is None


def test_app_role_cannot_read_answer_keys_but_grading_still_works(app_engine, seeded):
    """App-role credentials alone must not leak every answer: no grant on the table, one key at a time."""
    from sqlalchemy.exc import ProgrammingError

    with app_engine.connect() as c, pytest.raises(ProgrammingError, match="permission denied"):
        c.execute(text("SELECT * FROM answer_keys"))
    with Session(app_engine) as s:
        key = grading.get_answer_key(s, seeded["approved"])
        assert key is not None and key.correct_option_ids == frozenset({"a"})
