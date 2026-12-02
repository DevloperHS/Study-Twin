"""learning_events: allow the quiz_answered and quiz_finished event types (chapter quiz behaviour)

The type list is written out here on purpose: a migration must not change when db.config does.

Revision ID: 0012
Revises: 0011
"""
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

BEFORE = ("lesson_block_opened", "text_selected", "explain_requested", "note_saved", "question_answered",
          "diagnostic_answered", "session_started", "session_ended", "report_filed", "refresher_shown",
          "diagnosis_challenged", "widget_interacted", "notes_activity")


def _set_types(types: tuple[str, ...]) -> None:
    listed = ", ".join(repr(t) for t in types)
    op.execute("ALTER TABLE learning_events DROP CONSTRAINT ck_learning_events_type_valid")
    op.execute(f"ALTER TABLE learning_events ADD CONSTRAINT ck_learning_events_type_valid "
               f"CHECK (type IN ({listed}))")


def upgrade() -> None:
    _set_types((*BEFORE, "quiz_answered", "quiz_finished"))


def downgrade() -> None:
    _set_types(BEFORE)  # refused by Postgres while quiz rows exist: events are append-only
