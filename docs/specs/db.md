# Spec: db component

Source: `docs/PRD-v7.md` 4.7 to 4.10 and `docs/specs/00-overview.md`. Code: `apps/api/db/`.

## 1. Objective

One place that owns the Postgres schema, its migrations and how the API talks to it. Other
components import models and session helpers from `db`. They never write DDL.

Success means:

- `alembic upgrade head` builds the whole schema on an empty database, and `downgrade base` removes it.
- A student can never read or write another student's rows, even if application code forgets the
  `WHERE` clause (row-level security is the second lock).
- `learning_events` can only be appended to.
- Answer keys cannot be reached through any question-read helper.
- Bad values (mastery outside 0..1, unknown states) are rejected by the database itself.

## 2. Commands

```
cd apps/api
uv sync
# dev database (owner role, DATABASE_URL, default localhost:54329/studytwin)
uv run alembic upgrade head
# test database (TEST_DATABASE_URL, default localhost:54329/studytwin_test)
ALEMBIC_DATABASE_URL=postgresql+psycopg://studytwin:studytwin@localhost:54329/studytwin_test uv run alembic upgrade head
uv run alembic downgrade base
uv run pytest tests -q -k db
```

## 3. Structure

```
apps/api/alembic.ini
apps/api/db/
  config.py        EMBEDDING_DIM, role names, URL helpers, enum value lists
  base.py          declarative Base with naming convention
  models/          content.py student.py events.py notes.py (import from db.models)
  session.py       engines, student_session(), system_session(), resolve_student_id()
  scope.py         scoped(stmt, student_id): the in-code lock
  content.py       question/lesson read helpers (never touch answer_keys)
  grading.py       the only reader of answer_keys
  migrations/      Alembic env + versions
apps/api/tests/unit/db/  apps/api/tests/integration/db/
```

## 4. Design decisions

- **Two roles.** The owner role (`studytwin`) runs migrations and the content importer. The app role
  `studytwin_app` (NOSUPERUSER, NOBYPASSRLS, no DDL) is what the API connects as. Superusers bypass
  RLS, so tests and the API must use the app role. RLS is enabled but not FORCEd, so the owner role
  (importer, staff tools, retention job) still sees every row. The API must never connect as owner.
- **RLS policy.** `student_id = app_student_id()`, where `app_student_id()` reads the transaction
  setting `app.student_id` (set with `set_config(..., true)`, i.e. `SET LOCAL`). Unset means NULL
  means no rows and no inserts. `students` uses `id`.
- **Sign-in lookup.** The student id is not known before the lookup by Supabase user id. The
  `SECURITY DEFINER` function `app_resolve_student(auth_user_id)` returns only that one id.
  The role is created only if missing (other suites share the cluster); set `APP_DB_PASSWORD` outside dev.
- **Content tables** (`concepts`, `concept_edges`, `lesson_blocks`, `questions`, `answer_keys`,
  `explanation_cache`) are not student data. The app role is read-only on them (explanation cache
  also insert/update). An RLS policy shows the app role only `approved` concepts, blocks and
  questions. The importer uses the owner role.
- **Status** `draft | checks_passed | approved | pulled` on concepts, lesson_blocks, questions. A CHECK
  requires `approved_by` for `approved`, and a non-empty source list for an approved concept.
- **answer_keys** is its own table. Models define no relationship between Question and AnswerKey.
  Only `db.grading.get_answer_key` reads it.
- **learning_events** is append-only: a row trigger rejects UPDATE and DELETE, a statement trigger
  rejects TRUNCATE. The one exception is erasing a student on request: the delete trigger lets a row
  go only when its student row no longer exists (the `ON DELETE CASCADE` path). The app role has no
  UPDATE or DELETE privilege on it anyway. Composite foreign keys `(student_id, session_id)` stop an
  event pointing at another student's session.
- **mastery_states CHECKs** encode PRD 2.4: mastery in [0,1]; `understood` and `solid` need mastery
  >= 0.8 and `misconception_passed`; `not_seen` needs zero evidence.
- **saved_notes**: generated `tsvector` column with a GIN index; `vector(EMBEDDING_DIM)` column with
  an HNSW cosine index. `EMBEDDING_DIM` lives in `db/config.py` (default 768); `llm/config.py`
  reuses it.
- **explanation_cache** keyed by `(block_id, block_version, level, variant)` with `concept_id`.
  Needed because PRD 4.8 requires caching by concept, block and level, and the daily AI cap
  depends on cache hits. `variant` covers the "simpler / steps / example" buttons. It holds only
  generic lesson text, no student data, so it is shared.
- **ai_calls** has no student id and no prompt text: model, version, purpose, tokens, cost, cache hit.
  Per-student explanation limits count `learning_events` of type `explain_requested`.
- Enums are `text` plus CHECK constraints (easy to evolve in migrations).
- Cycles in `concept_edges` are not blocked in SQL. The content importer validates the graph.
- `integrity_hash` on `learning_events` is a later phase (PRD 4.7).

## 5. Boundaries

- Always: scope every student query with `scoped()` and run it inside `student_session()`.
- Ask first: new tables, new roles, changing a CHECK that other components rely on.
- Never: join `answer_keys` into a question read; update or delete `learning_events`; connect the
  API as a superuser; put personal data in `ai_calls`.

## 6. Tasks (each: test first, then code, then commit)

1. Scaffold: uv project, config, base, test harness that creates a throwaway database.
2. Migration 0001: extensions, app role, `app_student_id`, `app_resolve_student`. Chain test.
3. Content tables + status CHECKs + explanation cache + answer_keys; content/grading helpers.
4. Student tables (students, sessions, attempts, mastery, misconceptions, revision, reports, ai_calls).
5. learning_events with the append-only trigger.
6. saved_notes with tsvector, GIN, pgvector, HNSW.
7. RLS and grants for the app role; session helpers; cross-student tests.
8. `scoped()` helper and Hypothesis property test.
9. Models/migrations parity test, review, simplify.

## 7. Public API for other components

```python
from db.models import Student, Concept, Question, Attempt, MasteryState, LearningEvent, SavedNote, ...
from db.session import (create_app_engine, create_owner_engine, student_session, system_session,
                        resolve_student_id, ensure_student)
from db.scope import scoped            # scoped(select(Model), Model, student_id)
from db.content import list_approved_questions, get_approved_question, list_approved_lesson_blocks, ...
from db.grading import get_answer_key  # the only reader of answer_keys
from db.config import EMBEDDING_DIM
```

Tests build a throwaway database per module on the test server (real migrations, real roles), so
parallel suites never wipe each other.
