"""row-level security on student tables, read-only content for the app role, grants

Revision ID: 0006
Revises: 0005
"""
from alembic import op

from db.config import APP_ROLE

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

# table -> privileges the app role gets. learning_events and attempts are insert-only history.
STUDENT_TABLES = {
    "students": "SELECT, INSERT, UPDATE, DELETE",
    "study_sessions": "SELECT, INSERT, UPDATE, DELETE",
    "attempts": "SELECT, INSERT",
    "mastery_states": "SELECT, INSERT, UPDATE, DELETE",
    "misconceptions": "SELECT, INSERT, UPDATE, DELETE",
    "revision_plans": "SELECT, INSERT, UPDATE, DELETE",
    "reports": "SELECT, INSERT, UPDATE, DELETE",
    "learning_events": "SELECT, INSERT",
    "saved_notes": "SELECT, INSERT, UPDATE, DELETE",
}
# table -> (privileges, rows the app role may see)
CONTENT_TABLES = {
    "concepts": ("SELECT", "status = 'approved'"),
    "lesson_blocks": ("SELECT", "status = 'approved'"),
    "questions": ("SELECT", "status = 'approved'"),
    "concept_edges": ("SELECT", "true"),
    "answer_keys": ("SELECT", "true"),  # read only through db.grading
    "explanation_cache": ("SELECT, INSERT, UPDATE", "true"),
}


def upgrade() -> None:
    # Not FORCEd: the owner role (importer, staff, retention job) must see every row. The app role
    # is never the owner, so the policies always bind it.
    for table, privileges in STUDENT_TABLES.items():
        owner = "id" if table == "students" else "student_id"
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY student_isolation ON {table} FOR ALL TO {APP_ROLE} "
                   f"USING ({owner} = app_student_id()) WITH CHECK ({owner} = app_student_id())")
        op.execute(f"GRANT {privileges} ON {table} TO {APP_ROLE}")

    for table, (privileges, visible) in CONTENT_TABLES.items():
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        check = " WITH CHECK (true)" if "INSERT" in privileges else ""
        op.execute(f"CREATE POLICY app_visible ON {table} FOR ALL TO {APP_ROLE} USING ({visible}){check}")
        op.execute(f"GRANT {privileges} ON {table} TO {APP_ROLE}")

    # No personal data in ai_calls, so no RLS. Insert and read only.
    op.execute(f"GRANT SELECT, INSERT ON ai_calls TO {APP_ROLE}")
    op.execute(f"GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}")

    # Sign-in: the student id is not known until we look it up by the Supabase user id.
    # SECURITY DEFINER lets this one lookup see students; it returns nothing but the id.
    op.execute("""
        CREATE FUNCTION app_resolve_student(p_auth_user_id text) RETURNS uuid
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
        $$ SELECT id FROM students WHERE auth_user_id = p_auth_user_id $$""")
    op.execute("REVOKE ALL ON FUNCTION app_resolve_student(text) FROM PUBLIC")
    op.execute(f"GRANT EXECUTE ON FUNCTION app_resolve_student(text) TO {APP_ROLE}")


def downgrade() -> None:
    op.execute("DROP FUNCTION app_resolve_student(text)")
    op.execute(f"REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {APP_ROLE}")
    op.execute(f"REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {APP_ROLE}")
    for table in STUDENT_TABLES:
        op.execute(f"DROP POLICY student_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    for table in CONTENT_TABLES:
        op.execute(f"DROP POLICY app_visible ON {table}")
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
