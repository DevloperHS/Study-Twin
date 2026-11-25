"""student tables: students, sessions, attempts, mastery, misconceptions, revision plans, reports, ai_calls

Revision ID: 0003
Revises: 0002
"""
from alembic import op

from db import config as c

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

OWNER = "student_id uuid NOT NULL DEFAULT app_student_id() REFERENCES students(id) ON DELETE CASCADE"


def one_of(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


def upgrade() -> None:
    op.execute(f"""
        CREATE TABLE students (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            auth_user_id text NOT NULL,
            age_band text,
            consent_version text,
            consented_at timestamptz,
            ai_consent boolean NOT NULL DEFAULT false,
            preferences jsonb NOT NULL DEFAULT '{{}}'::jsonb,
            subjects text[] NOT NULL DEFAULT '{{}}'::text[],
            created_at timestamptz NOT NULL DEFAULT now(),
            last_active_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_students PRIMARY KEY (id),
            CONSTRAINT uq_students_auth_user_id UNIQUE (auth_user_id),
            CONSTRAINT ck_students_age_band_valid CHECK ({one_of('age_band', c.AGE_BANDS)}))""")

    op.execute(f"""
        CREATE TABLE study_sessions (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            {OWNER},
            goal text,
            planned_minutes smallint NOT NULL DEFAULT 60,
            active_seconds integer NOT NULL DEFAULT 0,
            status text NOT NULL DEFAULT 'active',
            started_at timestamptz NOT NULL DEFAULT now(),
            ended_at timestamptz,
            CONSTRAINT pk_study_sessions PRIMARY KEY (id),
            CONSTRAINT uq_study_sessions_student_id UNIQUE (student_id, id),
            CONSTRAINT ck_study_sessions_status_valid CHECK ({one_of('status', c.SESSION_STATUSES)}),
            CONSTRAINT ck_study_sessions_planned_minutes_range CHECK (planned_minutes BETWEEN 1 AND 60),
            CONSTRAINT ck_study_sessions_active_seconds_nonneg CHECK (active_seconds >= 0))""")

    op.execute(f"""
        CREATE TABLE attempts (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            {OWNER},
            question_id uuid NOT NULL REFERENCES questions(id),
            question_version integer NOT NULL,
            session_id uuid,
            response jsonb NOT NULL,
            is_correct boolean NOT NULL,
            score double precision NOT NULL,
            response_ms integer,
            confidence text,
            hints_used smallint NOT NULL DEFAULT 0,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_attempts PRIMARY KEY (id),
            CONSTRAINT fk_attempts_session FOREIGN KEY (student_id, session_id)
                REFERENCES study_sessions (student_id, id),
            CONSTRAINT ck_attempts_score_range CHECK (score BETWEEN 0 AND 1),
            CONSTRAINT ck_attempts_response_ms_nonneg CHECK (response_ms >= 0),
            CONSTRAINT ck_attempts_hints_nonneg CHECK (hints_used >= 0),
            CONSTRAINT ck_attempts_confidence_valid CHECK ({one_of('confidence', c.CONFIDENCE_LEVELS)}))""")
    op.execute("CREATE INDEX ix_attempts_student_id_question_id ON attempts (student_id, question_id)")

    op.execute(f"""
        CREATE TABLE mastery_states (
            {OWNER},
            concept_id uuid NOT NULL REFERENCES concepts(id),
            mastery double precision NOT NULL DEFAULT 0,
            evidence_count integer NOT NULL DEFAULT 0,
            state text NOT NULL DEFAULT 'not_seen',
            misconception_passed boolean NOT NULL DEFAULT false,
            last_practised_at timestamptz,
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_mastery_states PRIMARY KEY (student_id, concept_id),
            CONSTRAINT ck_mastery_states_mastery_range CHECK (mastery BETWEEN 0 AND 1),
            CONSTRAINT ck_mastery_states_state_valid CHECK ({one_of('state', c.MASTERY_STATES)}),
            CONSTRAINT ck_mastery_states_evidence_nonneg CHECK (evidence_count >= 0),
            CONSTRAINT ck_mastery_states_understood_rule CHECK (
                state NOT IN ('understood', 'solid') OR (mastery >= 0.8 AND misconception_passed)),
            CONSTRAINT ck_mastery_states_not_seen_has_no_evidence CHECK (state <> 'not_seen' OR evidence_count = 0))""")

    op.execute(f"""
        CREATE TABLE misconceptions (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            {OWNER},
            concept_id uuid NOT NULL REFERENCES concepts(id),
            belief_key text NOT NULL,
            belief text NOT NULL,
            hypothesis text NOT NULL,
            evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
            confidence double precision NOT NULL DEFAULT 0,
            status text NOT NULL DEFAULT 'hypothesis',
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_misconceptions PRIMARY KEY (id),
            CONSTRAINT uq_misconceptions_student_id UNIQUE (student_id, concept_id, belief_key),
            CONSTRAINT ck_misconceptions_status_valid CHECK ({one_of('status', c.MISCONCEPTION_STATUSES)}),
            CONSTRAINT ck_misconceptions_confidence_range CHECK (confidence BETWEEN 0 AND 1))""")

    op.execute(f"""
        CREATE TABLE revision_plans (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            {OWNER},
            concept_id uuid NOT NULL REFERENCES concepts(id),
            due_from timestamptz NOT NULL,
            due_until timestamptz NOT NULL,
            priority double precision NOT NULL DEFAULT 0,
            reason text NOT NULL,
            status text NOT NULL DEFAULT 'pending',
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pk_revision_plans PRIMARY KEY (id),
            CONSTRAINT ck_revision_plans_status_valid CHECK ({one_of('status', c.REVISION_STATUSES)}),
            CONSTRAINT ck_revision_plans_window_ordered CHECK (due_until >= due_from),
            CONSTRAINT ck_revision_plans_priority_nonneg CHECK (priority >= 0))""")
    op.execute("CREATE UNIQUE INDEX uq_revision_plans_one_pending ON revision_plans (student_id, concept_id) "
               "WHERE status = 'pending'")
    op.execute("CREATE INDEX ix_revision_plans_student_id_due_from ON revision_plans (student_id, due_from)")

    op.execute(f"""
        CREATE TABLE reports (
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            {OWNER},
            target_type text NOT NULL,
            target_id uuid,
            message text NOT NULL,
            status text NOT NULL DEFAULT 'open',
            outcome text,
            created_at timestamptz NOT NULL DEFAULT now(),
            resolved_at timestamptz,
            CONSTRAINT pk_reports PRIMARY KEY (id),
            CONSTRAINT ck_reports_target_valid CHECK ({one_of('target_type', c.REPORT_TARGETS)}),
            CONSTRAINT ck_reports_status_valid CHECK ({one_of('status', c.REPORT_STATUSES)}),
            CONSTRAINT ck_reports_message_length CHECK (char_length(message) BETWEEN 1 AND 2000))""")
    op.execute("CREATE INDEX ix_reports_student_id ON reports (student_id)")

    op.execute("""
        CREATE TABLE ai_calls (
            id bigint GENERATED BY DEFAULT AS IDENTITY,
            occurred_at timestamptz NOT NULL DEFAULT now(),
            model text NOT NULL,
            model_version text,
            purpose text NOT NULL,
            input_tokens integer NOT NULL DEFAULT 0,
            output_tokens integer NOT NULL DEFAULT 0,
            cost_usd numeric(12, 6) NOT NULL DEFAULT 0,
            cache_hit boolean NOT NULL DEFAULT false,
            ok boolean NOT NULL DEFAULT true,
            latency_ms integer,
            CONSTRAINT pk_ai_calls PRIMARY KEY (id),
            CONSTRAINT ck_ai_calls_tokens_nonneg CHECK (input_tokens >= 0 AND output_tokens >= 0),
            CONSTRAINT ck_ai_calls_cost_nonneg CHECK (cost_usd >= 0))""")
    op.execute("CREATE INDEX ix_ai_calls_occurred_at ON ai_calls (occurred_at)")


def downgrade() -> None:
    for table in ("ai_calls", "reports", "revision_plans", "misconceptions", "mastery_states",
                  "attempts", "study_sessions", "students"):
        op.execute(f"DROP TABLE {table}")
