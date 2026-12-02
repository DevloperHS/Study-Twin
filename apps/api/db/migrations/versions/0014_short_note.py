"""saved_notes: doubt and question kinds, where a note came from, its status; two new event types

Adds kind, source, status, ai_generated, question_id and session_id to saved_notes (the Session Short Note),
lets learning_events hold doubt_marked and short_note_generated, and makes a struggled question one note per
student (so saving it twice cannot make two). Old rows keep their meaning: kind is filled from the lesson
block kind, exactly as the API used to work it out.

The lists are written out here on purpose: a migration must not change when db.config does.

Revision ID: 0014
Revises: 0013
"""
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

EVENTS_BEFORE = ("lesson_block_opened", "text_selected", "explain_requested", "note_saved", "question_answered",
                 "diagnostic_answered", "session_started", "session_ended", "report_filed", "refresher_shown",
                 "diagnosis_challenged", "widget_interacted", "notes_activity", "quiz_answered", "quiz_finished")
EVENTS_NEW = ("doubt_marked", "short_note_generated")


def _set_types(types: tuple[str, ...]) -> None:
    listed = ", ".join(repr(t) for t in types)
    op.execute("ALTER TABLE learning_events DROP CONSTRAINT ck_learning_events_type_valid")
    op.execute(f"ALTER TABLE learning_events ADD CONSTRAINT ck_learning_events_type_valid "
               f"CHECK (type IN ({listed}))")


def upgrade() -> None:
    op.execute("""
        ALTER TABLE saved_notes
            ADD COLUMN kind text NOT NULL DEFAULT 'explanation',
            ADD COLUMN source text NOT NULL DEFAULT 'manual',
            ADD COLUMN status text,
            ADD COLUMN ai_generated boolean NOT NULL DEFAULT false,
            ADD COLUMN question_id uuid REFERENCES questions(id) ON DELETE SET NULL,
            ADD COLUMN session_id uuid""")
    op.execute("""
        UPDATE saved_notes n SET kind = b.kind
        FROM lesson_blocks b WHERE b.id = n.source_block_id AND b.kind IN ('formula', 'diagram')""")
    op.execute("""
        ALTER TABLE saved_notes
            ADD CONSTRAINT ck_saved_notes_kind_valid
                CHECK (kind IN ('explanation', 'formula', 'example', 'diagram', 'doubt', 'question')),
            ADD CONSTRAINT ck_saved_notes_source_valid CHECK (source IN ('tap', 'pencil', 'quiz', 'manual')),
            ADD CONSTRAINT ck_saved_notes_status_valid CHECK (status IN ('open', 'resolved')),
            ADD CONSTRAINT ck_saved_notes_status_for_doubt_question
                CHECK ((status IS NOT NULL) = (kind IN ('doubt', 'question'))),
            ADD CONSTRAINT fk_saved_notes_session FOREIGN KEY (student_id, session_id)
                REFERENCES study_sessions (student_id, id) ON DELETE SET NULL (session_id)""")
    op.execute("""
        CREATE UNIQUE INDEX uq_saved_notes_one_question_note ON saved_notes (student_id, question_id)
        WHERE kind = 'question' AND question_id IS NOT NULL""")
    op.execute("CREATE INDEX ix_saved_notes_student_id_session_id ON saved_notes (student_id, session_id)")
    _set_types((*EVENTS_BEFORE, *EVENTS_NEW))


def downgrade() -> None:
    _set_types(EVENTS_BEFORE)  # refused by Postgres while these events exist: events are append-only
    op.execute("DROP INDEX ix_saved_notes_student_id_session_id")
    op.execute("DROP INDEX uq_saved_notes_one_question_note")
    op.execute("""
        ALTER TABLE saved_notes
            DROP CONSTRAINT fk_saved_notes_session, DROP CONSTRAINT ck_saved_notes_status_for_doubt_question,
            DROP CONSTRAINT ck_saved_notes_status_valid, DROP CONSTRAINT ck_saved_notes_source_valid,
            DROP CONSTRAINT ck_saved_notes_kind_valid,
            DROP COLUMN session_id, DROP COLUMN question_id, DROP COLUMN ai_generated, DROP COLUMN status,
            DROP COLUMN source, DROP COLUMN kind""")
