"""extensions, app role, student-id helpers

Revision ID: 0001
Revises:
"""
from alembic import op

from db.config import APP_ROLE, STUDENT_SETTING, app_password

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto")

    # The app role is cluster-wide: create it once, then make sure it can log in.
    # It is a plain role: no superuser, no BYPASSRLS, no DDL, so RLS always applies to it.
    password = app_password().replace("'", "''")
    # Advisory lock: parallel migrations (several test databases) must not update the role at once.
    op.execute("SELECT pg_advisory_xact_lock(hashtext('studytwin_app_role'))")
    # Only touch the role when it is missing or cannot log in: other suites share this cluster.
    op.execute(f"""
        DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
                CREATE ROLE {APP_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
                    PASSWORD '{password}';
            ELSIF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{APP_ROLE}' AND NOT rolcanlogin) THEN
                ALTER ROLE {APP_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE
                    PASSWORD '{password}';
            END IF;
        END $$""")
    op.execute(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}")

    # The signed-in student, set per transaction by db.session (SET LOCAL equivalent).
    op.execute(f"""
        CREATE FUNCTION app_student_id() RETURNS uuid
        LANGUAGE sql STABLE AS
        $$ SELECT NULLIF(current_setting('{STUDENT_SETTING}', true), '')::uuid $$""")


def downgrade() -> None:
    op.execute("DROP FUNCTION app_student_id()")
    op.execute(f"REVOKE USAGE ON SCHEMA public FROM {APP_ROLE}")
    # Extensions and the cluster-wide role stay: other databases and components may use them.
