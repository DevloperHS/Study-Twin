"""event_batches: allow a quiz run (up to 501 events) to be one idempotent batch

A chapter quiz run is one batch: every answer plus quiz_finished. The banks have up to 60 questions, so the old
limit of 50 events per batch (the POST /events limit) made a full run fail. POST /events keeps its own limit of 50.

Revision ID: 0013
Revises: 0012
"""
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE events_audit.event_batches DROP CONSTRAINT ck_event_batches_count")
    op.execute("ALTER TABLE events_audit.event_batches ADD CONSTRAINT ck_event_batches_count "
               "CHECK (event_count BETWEEN 1 AND 1000)")


def downgrade() -> None:
    op.execute("ALTER TABLE events_audit.event_batches DROP CONSTRAINT ck_event_batches_count")
    op.execute("ALTER TABLE events_audit.event_batches ADD CONSTRAINT ck_event_batches_count "
               "CHECK (event_count BETWEEN 1 AND 50)")  # refused while a larger batch is recorded
