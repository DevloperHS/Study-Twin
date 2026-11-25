"""Row-level security with the real app role. A superuser would bypass RLS, so nothing here uses one."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, ProgrammingError

from db.session import resolve_student_id, student_session, system_session
from tests.integration.db.test_content_tables import OPTIONS4, new_concept, new_question
from tests.integration.db.test_student_tables import new_student

STUDENT_TABLES = ("study_sessions", "attempts", "mastery_states", "misconceptions", "revision_plans",
                  "reports", "learning_events", "saved_notes")


@pytest.fixture(scope="module")
def world(migrated):
    """Two students, each with one row in every student-owned table, written as the owner."""
    with migrated.begin() as conn:
        concept = new_concept(conn, "approved", approved_by="r")
        question = new_question(conn, concept, "A", "mcq", OPTIONS4, status="approved", approved_by="r")
        out = {"concept": concept, "question": question}
        for who in ("a", "b"):
            s = new_student(conn)
            sess = conn.execute(text("INSERT INTO study_sessions (student_id) VALUES (:s) RETURNING id"), {"s": s}).scalar()
            p = {"s": s, "c": concept, "q": question, "sess": sess}
            conn.execute(text("INSERT INTO attempts (student_id, question_id, question_version, response, is_correct, score) "
                              "VALUES (:s, :q, 1, '{}', true, 1)"), p)
            conn.execute(text("INSERT INTO mastery_states (student_id, concept_id, mastery, evidence_count, state) "
                              "VALUES (:s, :c, 0.5, 1, 'shaky')"), p)
            conn.execute(text("INSERT INTO misconceptions (student_id, concept_id, belief_key, belief, hypothesis) "
                              "VALUES (:s, :c, 'k', 'b', 'h')"), p)
            conn.execute(text("INSERT INTO revision_plans (student_id, concept_id, due_from, due_until, reason) "
                              "VALUES (:s, :c, now(), now(), 'r')"), p)
            conn.execute(text("INSERT INTO reports (student_id, target_type, message) VALUES (:s, 'other', 'm')"), p)
            conn.execute(text("INSERT INTO learning_events (student_id, type, session_id) VALUES (:s, 'session_started', :sess)"), p)
            conn.execute(text("INSERT INTO saved_notes (student_id, selected_text) VALUES (:s, 'secret of ' || :s)"), p)
            out[who] = s
    return out


def count(session, table, student=None) -> int:
    sql = f"SELECT count(*) FROM {table}" + (" WHERE student_id = :s" if student else "")
    return session.execute(text(sql), {"s": student}).scalar()


def test_student_sees_only_own_rows_without_any_where_clause(app_engine, world):
    for who, other in (("a", "b"), ("b", "a")):
        with student_session(app_engine, world[who]) as s:
            for table in STUDENT_TABLES:
                assert count(s, table) == 1, table
                assert count(s, table, world[other]) == 0, table
            assert s.execute(text("SELECT id FROM students")).scalars().all() == [world[who]]


def test_nothing_visible_without_a_signed_in_student(app_engine, world):
    with system_session(app_engine) as s:
        for table in (*STUDENT_TABLES, "students"):
            assert count(s, table) == 0, table


def test_student_context_does_not_leak_across_pooled_connections(world, migrated):
    from sqlalchemy import create_engine
    from db import config
    engine = create_engine(config.app_url(migrated.url), pool_size=1, max_overflow=0)
    try:
        with student_session(engine, world["a"]) as s:
            assert count(s, "saved_notes") == 1
        with system_session(engine) as s:  # same physical connection, setting must be gone
            assert count(s, "saved_notes") == 0
    finally:
        engine.dispose()


def test_student_cannot_insert_rows_for_another_student(app_engine, world):
    inserts = {
        "reports": "INSERT INTO reports (student_id, target_type, message) VALUES (:o, 'other', 'x')",
        "saved_notes": "INSERT INTO saved_notes (student_id, selected_text) VALUES (:o, 'x')",
        "learning_events": "INSERT INTO learning_events (student_id, type) VALUES (:o, 'session_ended')",
        "mastery_states": "INSERT INTO mastery_states (student_id, concept_id) VALUES (:o, :c)",
        "students": "INSERT INTO students (id, auth_user_id) VALUES (:o, 'imposter')",
    }
    for table, sql in inserts.items():
        with pytest.raises(ProgrammingError, match="row-level security"):
            with student_session(app_engine, world["a"]) as s:
                s.execute(text(sql), {"o": world["b"], "c": world["concept"]})


def test_student_cannot_update_or_delete_another_students_rows(app_engine, world, migrated):
    with student_session(app_engine, world["a"]) as s:
        assert s.execute(text("UPDATE saved_notes SET note_text='pwned' WHERE student_id=:o"), {"o": world["b"]}).rowcount == 0
        assert s.execute(text("DELETE FROM saved_notes WHERE student_id=:o"), {"o": world["b"]}).rowcount == 0
        assert s.execute(text("UPDATE mastery_states SET mastery=1 WHERE student_id=:o"), {"o": world["b"]}).rowcount == 0
        assert s.execute(text("DELETE FROM students WHERE id=:o"), {"o": world["b"]}).rowcount == 0
    with migrated.connect() as conn:
        assert conn.execute(text("SELECT note_text FROM saved_notes WHERE student_id=:o"), {"o": world["b"]}).scalar() == ""
        assert conn.execute(text("SELECT count(*) FROM students WHERE id=:o"), {"o": world["b"]}).scalar() == 1


def test_student_cannot_hand_own_row_to_another_student(app_engine, world):
    with pytest.raises(ProgrammingError, match="row-level security"):
        with student_session(app_engine, world["a"]) as s:
            s.execute(text("UPDATE saved_notes SET student_id=:o"), {"o": world["b"]})


def test_inserts_default_to_the_signed_in_student(app_engine, world):
    with student_session(app_engine, world["a"]) as s:
        sid = s.execute(text("INSERT INTO saved_notes (selected_text) VALUES ('mine') RETURNING student_id")).scalar()
    assert sid == world["a"]


def test_owner_role_sees_everything(migrated, world):
    with migrated.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM saved_notes WHERE student_id IN (:a, :b)"),
                            {"a": world["a"], "b": world["b"]}).scalar() >= 2


def test_learning_events_cannot_be_changed_by_the_app_role(app_engine, world):
    for sql in ("UPDATE learning_events SET type='session_ended'", "DELETE FROM learning_events",
                "TRUNCATE learning_events"):
        with pytest.raises(DBAPIError):
            with student_session(app_engine, world["a"]) as s:
                s.execute(text(sql))


def test_app_role_has_no_ddl_and_read_only_content(app_engine, world):
    for sql in ("CREATE TABLE evil (x int)", "ALTER TABLE students ADD COLUMN x int", "DROP TABLE concepts",
                "UPDATE concepts SET name='x'", "DELETE FROM questions", "INSERT INTO answer_keys "
                "(question_id, correct_option_ids) VALUES (gen_random_uuid(), '[\"a\"]')"):
        with pytest.raises(ProgrammingError):
            with system_session(app_engine) as s:
                s.execute(text(sql))


def test_app_role_sees_only_approved_content(app_engine, world, migrated):
    with migrated.begin() as conn:
        draft_concept = new_concept(conn)
        draft_question = new_question(conn, world["concept"], "B", "msq",
                                      OPTIONS4.replace("]", ',{"id":"e","text":"5"}]'))
        conn.execute(text("INSERT INTO lesson_blocks (concept_id, position, body) VALUES (:c, 9, 'draft')"),
                     {"c": world["concept"]})
    with system_session(app_engine) as s:
        ids = lambda sql: set(s.execute(text(sql)).scalars())  # noqa: E731
        assert draft_concept not in ids("SELECT id FROM concepts")
        assert world["concept"] in ids("SELECT id FROM concepts")
        assert draft_question not in ids("SELECT id FROM questions")
        assert world["question"] in ids("SELECT id FROM questions")
        assert s.execute(text("SELECT count(*) FROM lesson_blocks WHERE body='draft'")).scalar() == 0


def test_app_role_can_use_explanation_cache_and_log_ai_calls(app_engine, world, migrated):
    with migrated.begin() as conn:
        block = conn.execute(text(
            "INSERT INTO lesson_blocks (concept_id, position, body, status, approved_by) "
            "VALUES (:c, 20, 'b', 'approved', 'r') RETURNING id"), {"c": world["concept"]}).scalar()
    with system_session(app_engine) as s:
        s.execute(text("INSERT INTO explanation_cache (concept_id, block_id, block_version, level, body, model) "
                       "VALUES (:c, :b, 1, 'basic', 'text', 'm')"), {"c": world["concept"], "b": block})
        s.execute(text("UPDATE explanation_cache SET hits = hits + 1 WHERE block_id=:b"), {"b": block})
        s.execute(text("INSERT INTO ai_calls (model, purpose) VALUES ('m', 'explain')"))
        assert s.execute(text("SELECT hits FROM explanation_cache WHERE block_id=:b"), {"b": block}).scalar() == 1


def test_resolve_student_by_auth_id(app_engine, migrated, world):
    with migrated.connect() as conn:
        auth = conn.execute(text("SELECT auth_user_id FROM students WHERE id=:s"), {"s": world["a"]}).scalar()
    assert resolve_student_id(app_engine, auth) == world["a"]
    assert resolve_student_id(app_engine, "nobody") is None


def test_student_can_erase_themselves_and_their_events_go_too(app_engine, migrated):
    sid = uuid.uuid4()
    with student_session(app_engine, sid) as s:
        s.execute(text("INSERT INTO students (id, auth_user_id) VALUES (:i, :a)"), {"i": sid, "a": f"auth-{sid}"})
        s.execute(text("INSERT INTO learning_events (type) VALUES ('session_started')"))
        s.execute(text("INSERT INTO saved_notes (selected_text) VALUES ('x')"))
    with student_session(app_engine, sid) as s:
        assert s.execute(text("DELETE FROM students WHERE id=:i"), {"i": sid}).rowcount == 1
    with migrated.connect() as conn:
        for table in ("learning_events", "saved_notes"):
            assert conn.execute(text(f"SELECT count(*) FROM {table} WHERE student_id=:i"), {"i": sid}).scalar() == 0
