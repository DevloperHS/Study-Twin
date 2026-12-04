"""app role: put the "extensions" schema on its search path, so search by meaning works on Supabase

On Supabase the pgvector type and its operators (<=>, <->, ...) live in the "extensions" schema. The login role the
API runs as (the app role) had no search path that includes it, so every search that compares a note's embedding
with the query failed with "operator does not exist: extensions.vector <=> ..." and GET /search answered HTTP 500.
Saving a note still worked (an insert needs no operator), which hid it.

The fix is a setting on the role, not on a table: new connections of the app role see "extensions" after "public".
On a database without that schema (a local or test one, where pgvector sits in "public") the extra name is simply
ignored, and the statement can be repeated.

Revision ID: 0017
Revises: 0016
"""
from alembic import op

from db.config import APP_ROLE

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(f'ALTER ROLE {APP_ROLE} SET search_path = "$user", public, extensions')


def downgrade() -> None:
    op.execute(f"ALTER ROLE {APP_ROLE} RESET search_path")
