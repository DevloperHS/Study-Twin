# Study Twin

**Learn forward, fix backward.** A study app for JEE and NEET aspirants that keeps a memory of every concept you learn, finds the real cause of your mistakes, and brings weak concepts back at the right time while you keep moving ahead.

![Status](https://img.shields.io/badge/status-prototype-orange)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic-v2-E92063?logo=pydantic&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![pgvector](https://img.shields.io/badge/pgvector-HNSW-336791)
![Google Gemini](https://img.shields.io/badge/Google%20Gemini-free%20tier-4285F4?logo=googlegemini&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Tests](https://img.shields.io/badge/tests-pytest%20%2B%20Hypothesis-0A9EDC?logo=pytest&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-PWA-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-45ba4b?logo=playwright&logoColor=white)

---

## Description

Most study tools tell you *what* you got wrong. They rarely tell you *why*. A student who is shaky on the Chain Rule loses marks in Application of Derivatives weeks later, and the score report only says "Application of Derivatives: weak".

Study Twin keeps a persistent model of the student, with one record per concept: how well they understand it, what evidence says so, and which wrong beliefs they may hold. That model decides what they see next.

**Three things it has to do well**

1. **Persistent learning memory** for every concept.
2. **Prerequisite-aware diagnosis** that finds the root cause, not just the wrong chapter.
3. **Predictive revision** that brings weak concepts back inside future topics, each with a plain reason ("Why this?").

**The learning loop**

```
Assess -> Overview -> Learn -> Interact -> Test -> Diagnose -> Revise -> Progress
   ^                                                                       |
   +---------- every step writes evidence into the learner model <---------+
```

**Who does what**

| Job | Done by |
|---|---|
| Grading, scoring, mastery, forgetting, due dates, root-cause walk, permissions | **Plain code**, tested with property tests |
| Explaining a tapped word, formula or line, in context of the lesson | **Gemini**, from approved lesson text |
| Drafting lessons and questions | **Gemini**, then checked by sympy and pint and by a second model that solves each question blind |
| Approving any lesson or question | **A person.** Nothing reaches a student without it |

The AI never grades, never changes a score and never decides mastery. If it is slow or out of quota, the app shows the written lesson explanation.

The full product spec is in [docs/PRD-v7.md](docs/PRD-v7.md).

---

## Features

- **Consent and data rights:** plain consent text, subject choice, question settings, full data export and delete.
- **Learner model:** mastery from Bayesian Knowledge Tracing, concept states (Not seen, Shaky, Understood, Solid), rebuildable from the saved answers.
- **Diagnosis:** wrong beliefs shown as hypotheses with evidence and confidence, a "challenge this" flow, and a root-cause walk up to 3 prerequisite levels deep.
- **Revision:** a "Due today" list from a forgetting estimate, at most 2 refreshers per session, "Why this?" reasons built from real attempts, and chapter revision sets.
- **Select to explain:** explanations from approved content, with a shared cache, per-student limits and a fallback to the written lesson.
- **Notes and search:** saved notes plus hybrid search (keyword and meaning) over notes, concepts, lessons and your own past mistakes.
- **Study timer and events:** server-clock timer up to 60 minutes, an append-only event log, and "Report a problem" on any lesson or question.
- **Assessment:** a 3-question diagnostic (skippable, shown as a first guess) and a topic test with transfer, true-grasp and misconception questions, graded by code only. Finishing a test opens the next topic even when it was failed.
- **Phone-first web app (PWA):** onboarding and consent, home with Due today, lesson reader with KaTeX, tap-to-explain, notes that read offline, study timer, topic test, diagnosis with an "I disagree" action, root-cause walk, refreshers with "Why this?", chapter revision and search.
- **Content pipeline:** a validated file format, an importer that can never mark content approved, and a generator with number and unit checks.

**Privacy and safety**

- Two locks on every student record: scoping in code and row-level security in Postgres.
- Answer keys live in their own table and are never in any response before an answer is submitted.
- No names, emails or phone numbers are ever sent to the AI.

---

## Tech stack

| Area | Choice |
|---|---|
| API | Python 3.12+, FastAPI, Pydantic v2 |
| Database | PostgreSQL 16 with pgvector (HNSW) and full-text search, SQLAlchemy 2, Alembic |
| Sign-in | Supabase Auth tokens, verified by the API (HS256) |
| Learner model | Plain Python: Bayesian Knowledge Tracing and a forgetting rule, in a pure `core` package with no I/O |
| AI | Google Gemini through the `google-genai` SDK behind one provider-independent `LLMClient` |
| Content checks | sympy (equations and numbers), pint (units) |
| Tests | pytest, Hypothesis, a real Postgres database and real signed tokens, with no mocks of our own code |
| Local services | Docker Compose |
| Web app | Next.js (App Router), TypeScript, Tailwind CSS, TanStack Query, KaTeX, a service worker for offline lessons, Vitest and Playwright |

---

## Project structure

```
apps/api/
  core/               pure logic: scoring, BKT, forgetting, rules (imports nothing else)
  db/                 models, Alembic migrations, row-level security, session helpers
  llm/                LLMClient, Gemini client, cache, limits, privacy guard
  common/             token check and the shared error shape
  identity_consent/   consent, subjects, preferences, export and delete
  content_topic/      content format, validator, importer, read routes
  learner_model/      mastery and concept states from attempts
  misconception/      wrong beliefs, challenges, root-cause walk
  revision/           due today, refreshers, chapter sets
  explain/            select to explain
  search/             notes and hybrid search
  events_audit/       events, timer, reports, call log, limit counters
  tests/              unit and integration tests
apps/web/              Next.js PWA (screens, select mode, service worker)
tests/e2e/            Playwright tests on the real stack, including the loop test
content/              chapter files (lessons, questions, answer keys, sources)
content_build/        chapter-building pipeline
docs/                 PRD and per-component specs
```

---

## Getting started

### Prerequisites

- [uv](https://docs.astral.sh/uv/) (installs Python and the dependencies) and [Node.js](https://nodejs.org/) 20 or newer
- A free [Supabase](https://supabase.com/) project: it provides sign-in and the database (Postgres with pgvector)
- A free [Google AI Studio](https://aistudio.google.com/) API key (no billing account needed)
- [Docker](https://docs.docker.com/get-docker/) is only needed to run the backend tests (step 7)

Use your own Supabase project. Do not ask for someone else's keys.

### 1. Set up your Supabase project (once)

1. **Authentication > Sign In / Providers > Anonymous**: turn it on. The app signs students in anonymously.
2. **Database > Extensions > `vector`**: turn it on.
3. **Connect > Session pooler**: copy the connection string. You need it in step 2.
4. **Project Settings > API**: copy the project URL and the `anon public` key.

### 2. Clone and configure

```bash
git clone https://github.com/DevloperHS/Study-Twin.git
cd Study-Twin
cp .env.example .env
```

`.env` in the repo root is the only env file. The API reads it, and the web app reads it too (`apps/web/scripts/with-root-env.mjs`). `.env.example` is the template: copy it, never put real values in it, and never commit `.env`. Fill in:

| Variable | What to put |
|---|---|
| `DATABASE_URL` | The pooler string from step 1 (owner: migrations and the content importer only). Start it with `postgresql+psycopg://`, put your database password in place of `<DB_PASSWORD>`, and write any `@` in the password as `%40`. |
| `APP_DB_PASSWORD` | A long random value you make up. The API runs as a limited role with this password. |
| `APP_DATABASE_URL` | Same host as `DATABASE_URL`, with user `studytwin_app.<your project ref>` and your `APP_DB_PASSWORD`. |
| `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` | Your project URL. Replace the project ref in the example with yours everywhere it appears. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The `anon public` key. |
| `GEMINI_API_KEY` | Your Google AI Studio key |

Leave `SUPABASE_JWT_SECRET` empty unless your project still signs tokens with the older shared secret (HS256). Projects with signing keys (ES256/RS256) are checked against the project's published keys, taken from `SUPABASE_URL`. The model names, limits and `NEXT_PUBLIC_API_URL` work as they are. For a shared or hosted setup also set `ANON_ID_SALT`.

### 3. Install and migrate

```bash
cd apps/api
uv sync
uv run --env-file ../../.env alembic upgrade head
```

This creates the tables, the row-level-security rules and the limited `studytwin_app` role in your Supabase database. If you change `APP_DB_PASSWORD` later, run `ALTER ROLE studytwin_app PASSWORD '<new value>'` as the owner.

### 4. Load the lessons

```bash
uv run --env-file ../../.env python -m content_topic.importer ../../content
```

The importer never approves anything. Students see only items whose status is `approved` with a named `approved_by`. The Differentiation chapter in `content/` is already marked approved, but it was approved without a line-by-line review: review it before real students use it. See [Content](#8-content) for the review flow.

### 5. Run the API

```bash
uv run --env-file ../../.env uvicorn app:app --port 8000
```

- Health check: http://localhost:8000/api/v1/health
- Interactive docs: http://localhost:8000/docs

Every route except the health check needs `Authorization: Bearer <token>`, and every content route also needs consent to be recorded first.

> **Local development token.** The API verifies tokens exactly as it would in production. There is no bypass flag. To try it without the web app, set `SUPABASE_JWT_SECRET` to any long random string and sign a token with that same secret:
>
> ```bash
> uv run --env-file ../../.env python -c "import jwt,os,time; print(jwt.encode({'sub':'me','aud':'authenticated','exp':int(time.time())+3600}, os.environ['SUPABASE_JWT_SECRET'], algorithm='HS256'))"
> ```
>
> Then call the API with `-H "Authorization: Bearer <that token>"`. This is for development only.

### 6. Run the web app

```bash
cd apps/web
npm install
npm run dev
```

Open http://localhost:3000 on a phone-sized window, with the API from step 5 running. On the first run the app asks for consent, then shows the subject you pick. The sample content is Maths, so pick Maths to see the Differentiation chapter. If the Supabase values are missing, screens say "Not connected yet" rather than faking a sign-in. To refresh the typed API client after the API changes, run `node scripts/gen-api.mjs` in `apps/web`.

Unit tests need nothing else:

```bash
npm test
```

### 7. Run the backend tests

The tests need a local Postgres with pgvector, never your Supabase project (they build and drop throwaway databases):

```bash
docker compose up -d      # Postgres 16 with pgvector on port 54329: databases studytwin and studytwin_test
cd apps/api
uv run --env-file ../../.env pytest tests -q
```

Tests run against the local Postgres above (`TEST_DATABASE_URL`). Each test module builds its own throwaway migrated database. Tests that call the real Gemini API are marked `gemini`, use a small number of calls and skip themselves when no key is set. The free tier is small, so run them sparingly:

```bash
uv run --env-file ../../.env pytest tests -q -m gemini
```

> **Windows note.** After a restart, port 54329 can fall inside a reserved range and Docker will refuse to bind it. Start the database with another port, for example `DB_PORT=54500 docker compose up -d`, and change the port in `TEST_DATABASE_URL` to match.

### 8. Content

```bash
# check every chapter file
uv run python -m content_topic.validate ../../content

# load validated content into the database (uses the owner role)
uv run --env-file ../../.env python -m content_topic.importer ../../content

# list what is waiting for a person to review
uv run python -m content_topic.review_queue

# generate the next chapters (resumes where it stopped; stops cleanly at the free quota)
uv run --env-file ../../.env python ../../content_build/run.py build
```

Generated content is marked `checks_passed`. It becomes visible to students only after a person edits its status to `approved` in the file and re-imports it.

---

## Documentation

- [Product requirements (PRD v7)](docs/PRD-v7.md)
- [Per-component specs](docs/specs/) with routes, JSON shapes and design notes
- [Blockers and owner tasks](BLOCKERS.md) and [build status](STATUS.md)
- [Competitor analysis](docs/competitor.md) (working draft)

---

## Final thoughts

Study Twin is a working **prototype**. The backend and the phone-first web app are built and tested end to end against a real database: the learner model, assessment, diagnosis, revision, explanations, notes and search, with more than 1,000 backend tests and over 200 browser tests.

**Not finished yet**

- **Content:** the Maths Differentiation chapter (4 concepts) is generated and marked approved so the app has something to show, but nobody has reviewed it line by line yet. Anything else a student sees must first be approved by a person. Physics, Chemistry and Biology chains are not started.
- **Real sign-in** needs a Supabase project. Until then the app stops at a configuration message.
- Still to do from the PRD's release checks: the human spot check of questions, the real-phone test on an iPhone and an Android, and the AI cost check.
- A few small gaps between the web app and the API are listed in [STATUS.md](STATUS.md).

**Things to know before relying on it**

- **Human review is a hard requirement.** Lessons and questions are checked by code and a second model, but a person must approve each one. Lesson text is only format-checked, so its maths needs a human reader.
- **The Gemini free tier is small** (on the order of 20 requests a day per model) and may use submitted content to improve Google's products. It is fine for building and testing. A public launch needs a paid tier or another provider, which the `LLMClient` interface allows.
- **Legal review** of India's data-protection rules, and of the AI provider's terms for the intended users, is needed before any public launch.
- Claims about learning gain are deliberately absent. They need real students to be measured first.

**Next steps:** generate and review the remaining chapters, set up Supabase, test on real phones, and deploy.

**License:** not chosen yet.
