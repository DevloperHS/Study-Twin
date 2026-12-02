"""learning_events: allow the notes_activity event type (what a student does on a notes book page)

The type list is written out here on purpose: a migration must not change when db.config does.

Revision ID: 0011
Revises: 0010
"""
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

BEFORE = ("lesson_block_opened", "text_selected", "explain_requested", "note_saved", "question_answered",
          "diagnostic_answered", "session_started", "session_ended", "report_filed", "refresher_shown",
          "diagnosis_challenged", "widget_interacted")


def _set_types(types: tuple[str, ...]) -> None:
    listed = ", ".join(repr(t) for t in types)
    op.execute("ALTER TABLE learning_events DROP CONSTRAINT ck_learning_events_type_valid")
    op.execute(f"ALTER TABLE learning_events ADD CONSTRAINT ck_learning_events_type_valid "
               f"CHECK (type IN ({listed}))")


def upgrade() -> None:
    _set_types((*BEFORE, "notes_activity"))


def downgrade() -> None:
    _set_types(BEFORE)  # refused by Postgres while notes_activity rows exist: events are append-only
