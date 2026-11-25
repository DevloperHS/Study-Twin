"""saved_notes with tsvector + GIN and pgvector + HNSW

Revision ID: 0005
Revises: 0004
"""
from alembic import op

from db.config import EMBEDDING_DIM
from db.models.notes import SEARCH_VECTOR_EXPR

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(f"""
        CREATE TABLE saved_notes (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            student_id uuid NOT NULL DEFAULT app_student_id() REFERENCES students(id) ON DELETE CASCADE,
            source_block_id uuid REFERENCES lesson_blocks(id) ON DELETE SET NULL,
            concept_id uuid REFERENCES concepts(id) ON DELETE SET NULL,
            selected_text text NOT NULL DEFAULT '',
            note_text text NOT NULL DEFAULT '',
            search_vector tsvector GENERATED ALWAYS AS ({SEARCH_VECTOR_EXPR}) STORED,
            embedding vector({EMBEDDING_DIM}),
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_saved_notes PRIMARY KEY (id),
            CONSTRAINT ck_saved_notes_has_text CHECK (char_length(selected_text || note_text) BETWEEN 1 AND 20000))""")
    op.execute("CREATE INDEX ix_saved_notes_search_vector ON saved_notes USING gin (search_vector)")
    op.execute("CREATE INDEX ix_saved_notes_embedding ON saved_notes USING hnsw (embedding vector_cosine_ops)")
    op.execute("CREATE INDEX ix_saved_notes_student_id_created_at ON saved_notes (student_id, created_at)")


def downgrade() -> None:
    op.execute("DROP TABLE saved_notes")
