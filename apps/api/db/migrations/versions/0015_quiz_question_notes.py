"""saved_notes: a struggled chapter-quiz question can be saved too (it has no database id, only a quiz id)

The chapter quiz lives in the app, so its questions are not rows in `questions`. `quiz_key` holds the quiz question's id
and chapter ("<chapter>/<question id>"), and makes it one note per student and quiz question, the same as a struggled
topic-test question.

Revision ID: 0015
Revises: 0014
"""
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE saved_notes ADD COLUMN quiz_key text")
    op.execute("ALTER TABLE saved_notes ADD CONSTRAINT ck_saved_notes_quiz_key_only_for_question "
               "CHECK (quiz_key IS NULL OR (kind = 'question' AND char_length(quiz_key) BETWEEN 3 AND 200))")
    op.execute("CREATE UNIQUE INDEX uq_saved_notes_one_quiz_question_note ON saved_notes (student_id, quiz_key) "
               "WHERE kind = 'question' AND quiz_key IS NOT NULL")


def downgrade() -> None:
    op.execute("DROP INDEX uq_saved_notes_one_quiz_question_note")
    op.execute("ALTER TABLE saved_notes DROP CONSTRAINT ck_saved_notes_quiz_key_only_for_question")
    op.execute("ALTER TABLE saved_notes DROP COLUMN quiz_key")
