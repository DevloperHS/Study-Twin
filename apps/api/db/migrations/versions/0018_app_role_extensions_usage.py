"""app role: USAGE on the "extensions" schema, the other half of the search-by-meaning fix (0017 alone was not enough)

0017 put "extensions" on the app role's search path. That did nothing: Postgres silently skips a schema on the path
when the role has no USAGE on it, and on Supabase only postgres, anon, authenticated, service_role and dashboard_user
have USAGE on "extensions". So the pgvector operators (<=>, ...) stayed invisible to the app role and GET /search
still answered HTTP 500 ("operator does not exist: extensions.vector <=> unknown").

This grants the app role USAGE on the schema (it can already EXECUTE the functions: they are open to PUBLIC). Only
when the schema exists: on a local or test database pgvector sits in "public" and nothing is needed. Repeating it is
harmless.

Revision ID: 0018
Revises: 0017
"""
from alembic import op

from db.config import APP_ROLE

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(f"""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
                GRANT USAGE ON SCHEMA extensions TO {APP_ROLE};
            END IF;
        END $$""")


def downgrade() -> None:
    op.execute(f"""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
                REVOKE USAGE ON SCHEMA extensions FROM {APP_ROLE};
            END IF;
        END $$""")
