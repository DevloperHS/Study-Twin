# Study Twin: build overview and shared contracts

Source of truth: `docs/PRD-v7.md`. This file only fixes the shared contracts so components built in parallel fit together. If this file and the PRD disagree, the PRD wins.

## Workflow every component follows (agent-skills)

1. `/spec` : write `docs/specs/<component>.md` (requirements, design, tasks) before code.
2. `/planning` : break it into small tasks.
3. `/build` : one feature at a time (incremental-implementation, test-driven-development).
4. `/test` : unit tests after every feature. Real database, real HTTP, no mocks of our own code.
5. `/review` and `/code-simplify` before the component is declared done.
6. Integration tests against the components it talks to.

## Layout (PRD 4.6)

```
apps/api/            FastAPI service
  core/              pure logic, no I/O (scoring, BKT, forgetting, rules, schemas)
  db/                SQLAlchemy models, Alembic migrations, session helpers
  llm/               LLMClient interface, Gemini client, cache, limits, ai_calls log
  identity_consent/  content_topic/  assessment/  learner_model/  revision/
  misconception/     search/  explain/  events_audit/
  tests/unit  tests/integration
apps/web/            Next.js PWA
content/             approved chapter files and sources
content_build/       chapter-building pipeline (PRD 4.2)
tests/e2e/           Playwright phone tests and the loop test
```

Rule: `apps/api/core` imports nothing from db, llm, web or any module.

## Tooling decisions

- Python 3.13 with `uv` (PRD says 3.12; 3.13 is what is installed and is compatible). Project file: `apps/api/pyproject.toml`.
- Node 24, npm. Web app in `apps/web`.
- Real Postgres 16 with pgvector from `docker-compose.yml`, host port 54329. Databases: `studytwin` (dev) and `studytwin_test` (tests). Env var `DATABASE_URL`.
- Auth: Supabase Auth JWTs. The API verifies the token with `SUPABASE_JWT_SECRET` (HS256) or `SUPABASE_JWKS_URL`. Tests sign real JWTs with the test secret and call the real verifier. No bypass flag exists in production code.
- AI: Gemini through `google-genai`. Models from env: `GEMINI_MODEL_MAIN=gemini-3.8-flash`, `GEMINI_MODEL_SMALL=gemini-3.5-flash-lite`, `GEMINI_MODEL_CHECK=gemini-4-hydrogen` (fallback `gemini-3.6-flash`), `GEMINI_MODEL_EMBED=gemini-embedding-2`. Key: `GEMINI_API_KEY`. Never committed.
- Embedding dimension is fixed by one constant in `apps/api/llm/config.py` and used by the `saved_notes` migration.

## API conventions

- All routes under `/api/v1`. JSON in and out, Pydantic v2 models.
- Every route except `/api/v1/health` needs `Authorization: Bearer <jwt>`. The student id comes only from the token, never from the request body.
- Every query is scoped to the signed-in student in code. Row-level security in Postgres is the second lock.
- Answer keys are never in any response before the attempt is submitted.
- Errors: `{"error": {"code": "...", "message": "..."}}` with a correct HTTP status.

## Events (events_audit owns the table, every module writes through its interface)

Append-only `learning_events`. Event types: `lesson_block_opened`, `text_selected`, `explain_requested`, `note_saved`, `question_answered`, `diagnostic_answered`, `session_started`, `session_ended`, `report_filed`, `refresher_shown`, `diagnosis_challenged`. Each has `student_id`, `type`, `occurred_at`, `concept_id` (nullable), `session_id` (nullable), `details` (JSONB, small).

## Content and approval

- Content files live in `content/<subject>/<chapter>/` as JSON and are loaded into the database by an importer.
- Every lesson block, question and concept has `status`: `draft`, `checks_passed`, `approved`, `pulled`. Students only ever see `approved`.
- Only a human sets `approved`. Agents stop at `checks_passed` and list what awaits review in `docs/REVIEW-QUEUE.md`.
- Every concept lists its sources.

## Design (PRD 2.12)

White background, black text, Inter, KaTeX. One accent blue, used only for the tracked number. One black main button per screen, at the bottom. Tap targets at least 44 px. Use `100dvh` and safe areas, never `100vh`. No streaks, points, badges or leaderboards. Phone first.

## Git

- Identity is set in repo config: DevloperHS. Never change it.
- Never write the name of any AI assistant in commits, branches, code, comments or docs.
- Each commit message ends with the line `Authored by kiro-agent`.
- Small commits, one feature each. Feature branches merged to `main` after the component's tests pass.
