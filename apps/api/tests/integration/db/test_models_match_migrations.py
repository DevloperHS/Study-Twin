from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text

from db import models  # noqa: F401
from db.base import Base

EXPECTED_TABLES = {
    "students", "concepts", "concept_edges", "lesson_blocks", "questions", "answer_keys", "learning_events",
    "attempts", "mastery_states", "misconceptions", "revision_plans", "saved_notes", "study_sessions",
    "ai_calls", "reports", "explanation_cache",
}


def test_every_prd_table_exists(migrated):
    with migrated.connect() as conn:
        tables = set(conn.execute(text("SELECT tablename FROM pg_tables WHERE schemaname='public'")).scalars())
    assert tables - {"alembic_version"} == EXPECTED_TABLES
    assert set(Base.metadata.tables) == EXPECTED_TABLES


def test_models_and_migrations_describe_the_same_schema(migrated):
    with migrated.connect() as conn:
        ctx = MigrationContext.configure(conn, opts={"compare_type": True})
        diff = compare_metadata(ctx, Base.metadata)
    assert diff == []


def test_every_student_table_has_row_level_security(migrated):
    student_tables = {t for t, tbl in Base.metadata.tables.items() if "student_id" in tbl.c} | {"students"}
    with migrated.connect() as conn:
        rls = set(conn.execute(text(
            "SELECT relname FROM pg_class WHERE relrowsecurity AND relnamespace='public'::regnamespace")).scalars())
    assert student_tables <= rls
    assert "ai_calls" not in student_tables  # no personal data there, by design
