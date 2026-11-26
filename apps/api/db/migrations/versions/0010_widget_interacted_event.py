"""learning_events: allow the widget_interacted event type (interactive visuals, PRD 2.15)

The type list is written out here on purpose: a migration must not change when db.config does.

Revision ID: 0010
Revises: 0009
"""
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

BEFORE = ("lesson_block_opened", "text_selected", "explain_requested", "note_saved", "question_answered",
          "diagnostic_answered", "session_started", "session_ended", "report_filed", "refresher_shown",
          "diagnosis_challenged")


def _set_types(types: tuple[str, ...]) -> None:
    listed = ", ".join(repr(t) for t in types)
    op.execute("ALTER TABLE learning_events DROP CONSTRAINT ck_learning_events_type_valid")
    op.execute(f"ALTER TABLE learning_events ADD CONSTRAINT ck_learning_events_type_valid "
               f"CHECK (type IN ({listed}))")


def upgrade() -> None:
    _set_types((*BEFORE, "widget_interacted"))


def downgrade() -> None:
    _set_types(BEFORE)  # refused by Postgres while widget_interacted rows exist: events are append-only
