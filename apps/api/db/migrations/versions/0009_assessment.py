"""assessment: test runs and their ordered questions (own schema, row-level security)

The tables live in schema `assessment` so the db component's public table list stays exact.

Revision ID: 0009
Revises: 0008
"""
from alembic import op

from db.config import APP_ROLE

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE SCHEMA assessment")
    op.execute(f"GRANT USAGE ON SCHEMA assessment TO {APP_ROLE}")

    # One quiz of one student: a diagnostic, a topic test or a root-cause check.
    op.execute("""
        CREATE TABLE assessment.runs (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            student_id uuid NOT NULL DEFAULT app_student_id() REFERENCES students(id) ON DELETE CASCADE,
            kind text NOT NULL,
            chapter_id text,
            concept_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
            status text NOT NULL DEFAULT 'in_progress',
            summary jsonb,
            started_at timestamptz NOT NULL DEFAULT now(),
            finished_at timestamptz,
            UNIQUE (student_id, id),
            CONSTRAINT ck_runs_kind CHECK (kind IN ('diagnostic', 'topic_test', 'root_check')),
            CONSTRAINT ck_runs_status CHECK (status IN ('in_progress', 'finished')),
            CONSTRAINT ck_runs_finished CHECK ((status = 'finished') = (finished_at IS NOT NULL)),
            CONSTRAINT ck_runs_concepts CHECK (jsonb_typeof(concept_ids) = 'array'))""")

    # The ordered questions of a run and the per-question answered flag (the resume point).
    op.execute("""
        CREATE TABLE assessment.run_items (
            run_id uuid NOT NULL,
            student_id uuid NOT NULL DEFAULT app_student_id(),
            position integer NOT NULL,
            concept_id uuid NOT NULL REFERENCES concepts(id),
            question_id uuid NOT NULL REFERENCES questions(id),
            purpose text NOT NULL,
            attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
            status text NOT NULL DEFAULT 'pending',
            selected jsonb,
            confidence text,
            passed boolean,
            band text,
            note text,
            answered_at timestamptz,
            PRIMARY KEY (run_id, position),
            UNIQUE (run_id, question_id),
            FOREIGN KEY (student_id, run_id) REFERENCES assessment.runs (student_id, id) ON DELETE CASCADE,
            CONSTRAINT ck_run_items_status CHECK (status IN ('pending', 'answered', 'skipped')),
            CONSTRAINT ck_run_items_position CHECK (position >= 1),
            CONSTRAINT ck_run_items_purpose CHECK (purpose IN ('A', 'B', 'C')),
            CONSTRAINT ck_run_items_confidence CHECK (confidence IN ('guessing', 'fairly_sure', 'certain')),
            CONSTRAINT ck_run_items_band CHECK (band IN ('passed', 'almost', 'not_yet')))""")

    for table in ("runs", "run_items"):
        op.execute(f"ALTER TABLE assessment.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY student_isolation ON assessment.{table} FOR ALL TO {APP_ROLE} "
                   f"USING (student_id = app_student_id()) WITH CHECK (student_id = app_student_id())")
        op.execute(f"GRANT SELECT, INSERT, UPDATE ON assessment.{table} TO {APP_ROLE}")


def downgrade() -> None:
    op.execute("DROP SCHEMA assessment CASCADE")
