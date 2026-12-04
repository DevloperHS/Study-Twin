# Tech

| Area | Choice |
|---|---|
| API (`apps/api`) | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic |
| Database | PostgreSQL with pgvector and full-text search; row-level security through `student_session` |
| Sign-in | Supabase Auth tokens, verified by the API |
| Learner model | Pure Python `core` package (Bayesian Knowledge Tracing, forgetting rule), no I/O |
| AI | Google Gemini behind one provider-independent `LLMClient` |
| Web (`apps/web`) | Next.js (App Router), TypeScript, Tailwind CSS, TanStack Query, KaTeX, service worker |
| Tests | pytest + Hypothesis on a real Postgres; Vitest; Playwright |

## Working rules

- Write the component spec first, then small tasks, then code with tests after every feature.
- Tests use a real database and real HTTP. No mocks of our own code.
- Never run tests or checks against the real database in a way that changes data: use a rolled-back transaction.
- Migrations: Alembic, one revision per change, repeatable where possible.
- Keep the two apps in separate folders: `apps/api` and `apps/web`.
