"""answer_keys: the app role can no longer read the table; one lookup function only (was a second migration "0009")

This used to be a second file numbered 0009 next to 0009_assessment. Alembic keeps only one migration per number, so
this one was never part of the chain: it was a second head, `alembic upgrade head` refused to run, and a database
built from the chain (or upgraded from an older one) had no answer_key_for(). It is now a normal step at the end of
the chain, and it is safe to run on a database that already has it (every statement can be repeated): a database that
already got the function some other way is left as it is.

Before, the app role had SELECT on all of answer_keys (filtered by "true"), so app-role credentials could read every
answer. Now the table has no app-role grant at all, and grading reads one key at a time through answer_key_for(question_id),
a SECURITY DEFINER function owned by the migration (owner) role that returns the key of one approved question.

Revision ID: 0016
Revises: 0015
"""
from alembic import op

from db.config import APP_ROLE

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DROP POLICY IF EXISTS app_visible ON answer_keys")
    op.execute(f"REVOKE ALL ON answer_keys FROM {APP_ROLE}")
    op.execute("""
        CREATE OR REPLACE FUNCTION answer_key_for(q uuid)
        RETURNS TABLE (question_id uuid, correct_option_ids jsonb, option_beliefs jsonb, numeric_key jsonb, explanation text)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
            SELECT k.question_id, k.correct_option_ids, k.option_beliefs, k.numeric_key, k.explanation
            FROM answer_keys k JOIN questions qq ON qq.id = k.question_id
            WHERE k.question_id = q AND qq.status = 'approved'
        $$""")
    op.execute("REVOKE ALL ON FUNCTION answer_key_for(uuid) FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION answer_key_for(uuid) TO {APP_ROLE}")


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS answer_key_for(uuid)")
    op.execute(f"GRANT SELECT ON answer_keys TO {APP_ROLE}")
    op.execute("DROP POLICY IF EXISTS app_visible ON answer_keys")
    op.execute(f"CREATE POLICY app_visible ON answer_keys FOR ALL TO {APP_ROLE} USING (true)")
