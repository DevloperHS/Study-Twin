import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, ProgrammingError

from db.session import student_session, system_session

TABLES = {"runs", "run_items"}


def test_tables_live_in_their_own_schema(owner_engine):
    with owner_engine.connect() as c:
        found = set(c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='assessment'")).scalars())
        public = set(c.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public'")).scalars())
    assert found == TABLES
    assert not TABLES & public


def test_both_tables_have_row_level_security_for_the_app_role(owner_engine):
    with owner_engine.connect() as c:
        rls = set(c.execute(text(
            "SELECT relname FROM pg_class WHERE relrowsecurity AND relnamespace='assessment'::regnamespace")).scalars())
        policies = c.execute(text(
            "SELECT tablename, policyname, qual FROM pg_policies WHERE schemaname='assessment'")).all()
    assert rls == TABLES
    assert {p.tablename for p in policies} == TABLES
    assert all(p.policyname == "student_isolation" and "app_student_id()" in p.qual for p in policies)


def _make_run(engine, student_id) -> uuid.UUID:
    with student_session(engine, student_id) as s:
        return s.execute(text(
            "INSERT INTO assessment.runs (kind, concept_ids) VALUES ('topic_test', '[]') RETURNING id")).scalar()


def test_a_student_sees_only_their_own_runs(app_engine, student, other_student):
    mine = _make_run(app_engine, student.id)
    theirs = _make_run(app_engine, other_student.id)
    with student_session(app_engine, student.id) as s:
        ids = set(s.execute(text("SELECT id FROM assessment.runs")).scalars())
    assert mine in ids and theirs not in ids


def test_no_student_means_no_rows_and_no_inserts(app_engine, student):
    _make_run(app_engine, student.id)
    with system_session(app_engine) as s:
        assert s.execute(text("SELECT count(*) FROM assessment.runs")).scalar() == 0
    with pytest.raises(DBAPIError), system_session(app_engine) as s:
        s.execute(text("INSERT INTO assessment.runs (kind, concept_ids) VALUES ('topic_test', '[]')"))


def test_cannot_write_a_row_for_another_student(app_engine, student, other_student):
    with pytest.raises(DBAPIError), student_session(app_engine, student.id) as s:
        s.execute(text("INSERT INTO assessment.runs (student_id, kind, concept_ids) "
                       "VALUES (:o, 'topic_test', '[]')"), {"o": other_student.id})


def test_checks_reject_bad_values(app_engine, student):
    for stmt in ("INSERT INTO assessment.runs (kind, concept_ids) VALUES ('exam', '[]')",
                 "INSERT INTO assessment.runs (kind, concept_ids, status) VALUES ('topic_test', '[]', 'done')",
                 "INSERT INTO assessment.runs (kind, concept_ids, status) VALUES ('topic_test', '[]', 'finished')"):
        with pytest.raises(DBAPIError), student_session(app_engine, student.id) as s:
            s.execute(text(stmt))


def test_app_role_cannot_change_the_schema(app_engine):
    with pytest.raises(ProgrammingError), system_session(app_engine) as s:
        s.execute(text("ALTER TABLE assessment.runs ADD COLUMN x int"))


def test_deleting_a_student_removes_their_runs(app_engine, owner_engine, student):
    run_id = _make_run(app_engine, student.id)
    with owner_engine.begin() as c:
        c.execute(text("DELETE FROM students WHERE id = :i"), {"i": student.id})
        assert c.execute(text("SELECT count(*) FROM assessment.runs WHERE id = :i"), {"i": run_id}).scalar() == 0
