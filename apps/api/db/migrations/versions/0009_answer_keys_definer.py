"""answer_keys: the app role can no longer read the table; one lookup function only

Before, the app role had SELECT on all of answer_keys (filtered by "true"), so app-role credentials
could read every answer. Now the table has no app-role grant at all, and grading reads one key at a
time through answer_key_for(question_id), a SECURITY DEFINER function owned by the migration (owner)
role that returns the key of one approved question.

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
    op.execute("DROP POLICY IF EXISTS app_visible ON answer_keys")
    op.execute(f"REVOKE ALL ON answer_keys FROM {APP_ROLE}")
    op.execute("""
        CREATE FUNCTION answer_key_for(q uuid)
        RETURNS TABLE (question_id uuid, correct_option_ids jsonb, option_beliefs jsonb, numeric_key jsonb, explanation text)
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
            SELECT k.question_id, k.correct_option_ids, k.option_beliefs, k.numeric_key, k.explanation
            FROM answer_keys k JOIN questions qq ON qq.id = k.question_id
            WHERE k.question_id = q AND qq.status = 'approved'
        $$""")
    op.execute("REVOKE ALL ON FUNCTION answer_key_for(uuid) FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION answer_key_for(uuid) TO {APP_ROLE}")


def downgrade() -> None:
    op.execute("DROP FUNCTION answer_key_for(uuid)")
    op.execute(f"GRANT SELECT ON answer_keys TO {APP_ROLE}")
    op.execute(f"CREATE POLICY app_visible ON answer_keys FOR ALL TO {APP_ROLE} USING (true)")
