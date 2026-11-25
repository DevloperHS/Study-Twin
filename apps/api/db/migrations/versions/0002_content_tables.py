"""content tables: concepts, edges, lesson blocks, questions, answer keys, explanation cache

Revision ID: 0002
Revises: 0001
"""
from alembic import op

from db import config as c

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def content_columns(table: str) -> str:
    """status, reviewer, timestamps and their CHECKs, shared by the three approvable tables."""
    return f"""
        status text NOT NULL DEFAULT 'draft',
        approved_by text,
        approved_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT ck_{table}_status_valid CHECK ({one_of('status', c.CONTENT_STATUSES)}),
        CONSTRAINT ck_{table}_approved_has_reviewer CHECK (status <> 'approved' OR approved_by IS NOT NULL)"""


def upgrade() -> None:
    op.execute(f"""
        CREATE TABLE concepts (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            slug text NOT NULL,
            subject text NOT NULL,
            chapter text NOT NULL,
            name text NOT NULL,
            difficulty smallint NOT NULL DEFAULT 3,
            sources jsonb NOT NULL DEFAULT '[]'::jsonb,
            {content_columns('concepts')},
            CONSTRAINT pk_concepts PRIMARY KEY (id),
            CONSTRAINT uq_concepts_slug UNIQUE (slug),
            CONSTRAINT ck_concepts_difficulty_range CHECK (difficulty BETWEEN 1 AND 5),
            CONSTRAINT ck_concepts_approved_has_sources
                CHECK (status <> 'approved' OR jsonb_array_length(sources) > 0))""")

    op.execute("""
        CREATE TABLE concept_edges (
            concept_id uuid NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
            prerequisite_id uuid NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
            CONSTRAINT pk_concept_edges PRIMARY KEY (concept_id, prerequisite_id),
            CONSTRAINT ck_concept_edges_no_self_loop CHECK (concept_id <> prerequisite_id))""")
    op.execute("CREATE INDEX ix_concept_edges_prerequisite_id ON concept_edges (prerequisite_id)")

    op.execute(f"""
        CREATE TABLE lesson_blocks (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            concept_id uuid NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
            position integer NOT NULL,
            kind text NOT NULL DEFAULT 'text',
            body text NOT NULL,
            version integer NOT NULL DEFAULT 1,
            {content_columns('lesson_blocks')},
            CONSTRAINT pk_lesson_blocks PRIMARY KEY (id),
            CONSTRAINT uq_lesson_blocks_concept_id UNIQUE (concept_id, position),
            CONSTRAINT ck_lesson_blocks_version_positive CHECK (version >= 1))""")
    op.execute("CREATE INDEX ix_lesson_blocks_concept_id ON lesson_blocks (concept_id)")

    op.execute(f"""
        CREATE TABLE questions (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            concept_id uuid NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
            purpose varchar(1) NOT NULL,
            kind text NOT NULL,
            stem text NOT NULL,
            options jsonb NOT NULL,
            version integer NOT NULL DEFAULT 1,
            {content_columns('questions')},
            CONSTRAINT pk_questions PRIMARY KEY (id),
            CONSTRAINT uq_questions_concept_id UNIQUE (concept_id, purpose, version),
            CONSTRAINT ck_questions_purpose_valid CHECK ({one_of('purpose', c.QUESTION_PURPOSES)}),
            CONSTRAINT ck_questions_kind_valid CHECK ({one_of('kind', c.QUESTION_KINDS)}),
            CONSTRAINT ck_questions_purpose_matches_kind CHECK ((purpose = 'A') = (kind = 'mcq')),
            CONSTRAINT ck_questions_option_count
                CHECK (jsonb_array_length(options) = CASE kind WHEN 'mcq' THEN 4 ELSE 5 END),
            CONSTRAINT ck_questions_version_positive CHECK (version >= 1))""")
    op.execute("CREATE INDEX ix_questions_concept_id ON questions (concept_id)")

    op.execute("""
        CREATE TABLE answer_keys (
            question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
            correct_option_ids jsonb NOT NULL,
            option_beliefs jsonb NOT NULL DEFAULT '{}'::jsonb,
            numeric_key jsonb,
            explanation text,
            CONSTRAINT pk_answer_keys PRIMARY KEY (question_id),
            CONSTRAINT ck_answer_keys_has_correct_option CHECK (jsonb_array_length(correct_option_ids) >= 1))""")

    op.execute(f"""
        CREATE TABLE explanation_cache (
            block_id uuid NOT NULL REFERENCES lesson_blocks(id) ON DELETE CASCADE,
            block_version integer NOT NULL,
            level text NOT NULL,
            variant text NOT NULL DEFAULT 'default',
            concept_id uuid NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
            body text NOT NULL,
            model text NOT NULL,
            hits integer NOT NULL DEFAULT 0,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_explanation_cache PRIMARY KEY (block_id, block_version, level, variant),
            CONSTRAINT ck_explanation_cache_level_valid CHECK ({one_of('level', c.EXPLAIN_LEVELS)}),
            CONSTRAINT ck_explanation_cache_variant_valid CHECK ({one_of('variant', c.EXPLAIN_VARIANTS)}))""")


def downgrade() -> None:
    for table in ("explanation_cache", "answer_keys", "questions", "lesson_blocks", "concept_edges", "concepts"):
        op.execute(f"DROP TABLE {table}")
