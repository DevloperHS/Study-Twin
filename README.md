<p align="center">
  <img src="docs/assets/logo.png" alt="Study Twin logo" width="120">
</p>

<h1 align="center">Study Twin</h1>

<p align="center"><b>Learn forward, fix backward.</b> A study app for JEE and NEET aspirants that keeps a memory of every concept you learn, finds the real cause of your mistakes, and brings weak concepts back at the right time while you keep moving ahead.</p>

<p align="center">
  <a href="https://study-twin-web-x7zm.onrender.com/"><b>Live app</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#getting-started">Run it locally</a> ·
  <a href="docs/PRD-v7.md">Product spec</a> ·
  <a href=".kiro/specs/">Kiro specs</a>
</p>

> The live app runs on a free tier, so the first request after a quiet period can take up to a minute to wake. Open it on a phone, or a phone-sized window.

<p align="center">

![Status](https://img.shields.io/badge/status-prototype-orange) ![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white) ![Pydantic](https://img.shields.io/badge/Pydantic-v2-E92063?logo=pydantic&logoColor=white) ![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white) ![pgvector](https://img.shields.io/badge/pgvector-HNSW-336791) ![Google Gemini](https://img.shields.io/badge/Google%20Gemini-free%20tier-4285F4?logo=googlegemini&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white) ![Tests](https://img.shields.io/badge/tests-pytest%20%2B%20Hypothesis-0A9EDC?logo=pytest&logoColor=white) ![Next.js](https://img.shields.io/badge/Next.js-PWA-000000?logo=nextdotjs&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white) ![Playwright](https://img.shields.io/badge/Playwright-45ba4b?logo=playwright&logoColor=white)

</p>

## Contents

- [Description](#description)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Documentation](#documentation)
- [Built with Kiro and submission checklist](#built-with-kiro-and-submission-checklist)
- [Final thoughts](#final-thoughts)
- [License](#license)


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

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/assets/05-home.png" alt="Home with Due today"><br><sub>Home, with what is due today</sub></td>
    <td align="center"><img src="docs/assets/09-lesson.png" alt="Lesson reader"><br><sub>Lesson reader</sub></td>
    <td align="center"><img src="docs/assets/10-explain-sheet.png" alt="Select to explain"><br><sub>Select any text to explain it</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/assets/13-root-cause.png" alt="Root-cause walk"><br><sub>Root-cause walk</sub></td>
    <td align="center"><img src="docs/assets/14-notes.png" alt="Notes"><br><sub>Notes and doubts</sub></td>
    <td align="center"><img src="docs/assets/19-notes-book-magnetism.png" alt="Interactive notes book"><br><sub>Interactive notes book</sub></td>
  </tr>
</table>

---

## How it works

```mermaid
flowchart LR
    P["Phone-first web app<br/>Next.js PWA"] -->|"Bearer token"| A["API<br/>FastAPI"]
    S["Supabase Auth"] -->|"signs the token"| P
    A --> C["core: BKT, forgetting,<br/>root-cause walk (plain code)"]
    A --> D[("PostgreSQL + pgvector<br/>row-level security")]
    A -->|"LLMClient"| G["Gemini<br/>explains approved text only"]
    B["Content pipeline<br/>validate, generate, check"] --> R{"A person approves"}
    R --> D
```

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Features

- **Consent and data rights:** plain consent text, subject choice, question settings, full data export and delete.
- **Learner model:** mastery from Bayesian Knowledge Tracing, concept states (Not seen, Shaky, Understood, Solid), rebuildable from the saved answers.
- **Diagnosis:** wrong beliefs shown as hypotheses with evidence and confidence, a "challenge this" flow, and a root-cause walk up to 3 prerequisite levels deep.
- **Revision:** a "Due today" list from a forgetting estimate, at most 2 refreshers per session, "Why this?" reasons built from real attempts, and chapter revision sets.
- **Select to explain:** explanations from approved content, with a shared cache, per-student limits and a fallback to the written lesson.
- **Notes and search:** saved notes (explanations, formulas, examples, diagrams) plus doubts and struggled questions, each with an open or solved status, and hybrid search (keyword and meaning) over notes, concepts, lessons and your own past mistakes.
- **Interactive notes books:** chapter notes as page-turning 3D books with live sliders and visuals (Electrostatics, Magnetism, Newton's Laws, Solid State and 3D Geometry), and a Lens that explains a selected word from that chapter's own text only, with the page it came from.
- **Session short note:** one short note at the end of each study session: what you studied, the explanations you saved, your open doubts, the questions you struggled with, weak concepts and what is due next. "Save to note" and "Mark as doubt" are in the explain sheet, and you can add your own note or doubt. Struggled questions (skipped, missed twice or very slow, in topic tests, diagnostics and the chapter quiz) are saved by themselves and marked solved when you get them right. The note opens when the session ends and exports as Markdown or as a PDF in which no section is split across pages.
- **Behaviour-based tailoring:** the app notes what a student does as signals, never as verdicts: which notes pages were opened and for how long, taps, and how long each chapter-quiz answer took. From these it builds a per-chapter profile with the student's own baseline, tailors the chapter quiz to the pages they opened and how they answered, shows how much of each chapter's notes they have opened, and shows them what it has noted in "Your Learning Style" in Settings. Signals never change a score or a concept state, and no typed text, selected text or device fingerprint is stored.
- **Study timer and events:** server-clock timer up to 60 minutes, an append-only event log, and "Report a problem" on any lesson or question.
- **Assessment:** a 3-question diagnostic (skippable, shown as a first guess) and a topic test with transfer, true-grasp and misconception questions, graded by code only. Finishing a test opens the next topic even when it was failed.
- **Phone-first web app (PWA):** onboarding and consent, home with Due today, lesson reader with KaTeX, tap-to-explain, notes that read offline, study timer with a short note at the end, topic test, diagnosis with an "I disagree" action, root-cause walk, refreshers with "Why this?", chapter revision and search.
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
  search/             notes, doubts, struggled questions, the session short note and hybrid search
  behaviour/          notes-page and quiz signals, per-chapter profile, baseline and flags
  events_audit/       events, timer, reports, call log, limit counters
  tests/              unit and integration tests
apps/web/              Next.js PWA (screens, select mode, service worker, short note and its PDF export)
notes-src/            source and build script of the interactive notes books
tests/e2e/            Playwright tests on the real stack, including the loop test
content/              chapter files (lessons, questions, answer keys, sources)
content_build/        chapter-building pipeline
docs/                 PRD and per-component specs
.kiro/                specs and steering used with Kiro
```

---

## Getting started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) (for Postgres with pgvector)
- [uv](https://docs.astral.sh/uv/) (installs Python and the dependencies)
- A free [Google AI Studio](https://aistudio.google.com/) API key (no billing account needed)
- For real sign-in: a [Supabase](https://supabase.com/) project (see the note below)

### 1. Clone and configure

```bash
git clone https://github.com/DevloperHS/Study-Twin.git
cd Study-Twin
cp .env.example .env
```

Open `.env` and set at least:

| Variable | What it is |
|---|---|
| `GEMINI_API_KEY` | Your Google AI Studio key |
| `SUPABASE_JWT_SECRET` | The JWT secret of your Supabase project (Project settings, API) |

The other values already have working local defaults. Never commit `.env`. For any shared or hosted setup also set `APP_DB_PASSWORD` and `ANON_ID_SALT`.

### 2. Start the database

```bash
docker compose up -d
```

This starts Postgres 16 with pgvector on port `54329`, with a dev database (`studytwin`) and a test database (`studytwin_test`).

### 3. Install and migrate

```bash
cd apps/api
uv sync
uv run --env-file ../../.env alembic upgrade head
```

> **Upgrading an existing database? Run the migrations first.** The behaviour features (the quiz that adapts to how a
> student reads the notes, the progress bar on each chapter, and "Your Learning Style" in Settings) need the database to be
> at migration `0013`. `0012` adds the new quiz event types and `0013` raises the event limit so a full quiz run can be saved
> in one go. If you start the new API on an older database, saving a quiz run fails (the quiz itself still opens, because the
> phone sends the run in the background) and the tailoring has nothing to work from. Check where you are, and move up:
>
> ```bash
> uv run --env-file ../../.env alembic current    # should print 0018 (head)
> uv run --env-file ../../.env alembic upgrade head
> ```
>
> `0014` and `0015` are the Session Short Note (`0015` lets a struggled chapter-quiz question be saved too): doubt and question notes, their status and where they came from, and the
> `doubt_marked` and `short_note_generated` events. It only adds columns, indexes and checks, and never removes data. Without
> it, saving a note or opening a short note fails.
>
> `0017` and `0018` fix search by meaning on Supabase, where the pgvector operators live in the `extensions` schema: `0017` puts it on the app role's search path and `0018` gives the app role `USAGE` on it. Without them `GET /search` answers HTTP 500. Both can be run again.
>
> `0016` adds the grading lookup function `answer_key_for()`. It used to be a second migration numbered `0009`, which alembic
> could not run (two heads: `alembic upgrade head` refused), so some databases never got the function and answering a
> question failed. `0016` can be run on a database that already has the function.
>
> A new, empty database gets all of this from the command above. Migrations are applied by the owner role, never by the app.
>
> **To see the tailoring work:** give consent, open a chapter, read two or three notes pages for a minute (use the page's own
> Next button), tap Finish now, and open the quiz. Its first question says which pages it was built from, and every question
> shows a short reason in numbers. A student who has read nothing gets the plain, fixed quiz.

> `npm run dev` in `apps/web` starts only the web app. Start the API (step 4) in its own terminal, or the app shows
> "The API is not answering".

### 4. Run the API

```bash
uv run --env-file ../../.env uvicorn app:app --port 8000
```

- Health check: http://localhost:8000/api/v1/health
- Interactive docs: http://localhost:8000/docs

Every route except the health check needs `Authorization: Bearer <token>`, and every content route also needs consent to be recorded first.

> **Local development token.** The API verifies tokens exactly as it would in production. There is no bypass flag. To try it without Supabase, set `SUPABASE_JWT_SECRET` to any long random string and sign a token with that same secret:
>
> ```bash
> uv run --env-file ../../.env python -c "import jwt,os,time; print(jwt.encode({'sub':'me','aud':'authenticated','exp':int(time.time())+3600}, os.environ['SUPABASE_JWT_SECRET'], algorithm='HS256'))"
> ```
>
> Then call the API with `-H "Authorization: Bearer <that token>"`. This is for development only.

### 5. Run the web app

```bash
cd apps/web
cp .env.example .env.local      # set NEXT_PUBLIC_API_URL, and the two NEXT_PUBLIC_SUPABASE_* values
npm install
npm run dev
```

Open http://localhost:3000 on a phone-sized window. Until the Supabase values are set, the app shows "Sign-in is not set up yet" rather than faking a sign-in. To refresh the typed API client after the API changes, run the script in `apps/web/scripts`.

Browser tests run the real stack (real Postgres, real API, the built web app) at 360, 390 and 1280 px:

```bash
npm test                        # unit tests
npx playwright test             # end-to-end tests
```

> **Windows note.** After a restart, port 54329 can fall inside a reserved range and Docker will refuse to bind it. Start the database with another port, for example `DB_PORT=54500 docker compose up -d`, and change the port in `DATABASE_URL` and `TEST_DATABASE_URL` to match.

### 6. Run the backend tests

```bash
cd apps/api
uv run --env-file ../../.env pytest tests -q
```

Tests run against the real Postgres from step 2. Each test module builds its own throwaway migrated database. Tests that call the real Gemini API are marked `gemini`, use a small number of calls and skip themselves when no key is set. The free tier is small, so run them sparingly:

```bash
uv run --env-file ../../.env pytest tests -q -m gemini
```

### 7. Content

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
- [Architecture](docs/ARCHITECTURE.md): how the web app, API, database and AI fit together
- [Per-component specs](docs/specs/) with routes, JSON shapes and design notes
- [Blockers and owner tasks](BLOCKERS.md) and [build status](STATUS.md)
- [Competitor analysis](docs/competitor.md) (working draft)

---

## Built with Kiro and submission checklist

Kiro was used for the development of the whole project: the API, the database layer, the content pipeline and the phone-first web app. Each component was written spec first. The specs and the steering notes are in [`.kiro/`](.kiro/) at the root of the repository: [`.kiro/specs/`](.kiro/specs/) has one spec per component (requirements, design, tasks) and [`.kiro/steering/`](.kiro/steering/) holds the product rules, the tech choices and the folder layout. The same specs are also in [docs/specs/](docs/specs/).

Claude was used only on the side, to track down problems specific to the development machine's operating system (Windows ports, paths and line endings, for example). It did not write the app.

| Requirement | Where |
|---|---|
| Public GitHub repository | this repository |
| Open source license, visible in the About section | [MIT](LICENSE) |
| `/.kiro` directory at the root, not in `.gitignore` | [`.kiro/`](.kiro/) |
| Two separate folders for the two apps | [`apps/api`](apps/api) and [`apps/web`](apps/web) |
| Source, assets and instructions to run it | [Getting started](#getting-started) |
| Working app to try | [study-twin-web-x7zm.onrender.com](https://study-twin-web-x7zm.onrender.com/) |

---

## Final thoughts

Study Twin is a working **prototype**, deployed on Render with Supabase for the database and sign-in. The backend and the phone-first web app are built and tested end to end against a real database: the learner model, assessment, diagnosis, revision, explanations, notes and search, with more than 1,000 backend tests and over 200 browser tests.

**Not finished yet**

- **Content:** one chapter of Maths (differentiation) has lessons and questions, and four of its concepts are approved in the live database. The chapter files in this repository are marked `checks_passed`, so a fresh import shows no lessons until a person approves them. The rest of the Maths chain and the Physics, Chemistry and Biology lesson chains are not started. Five Physics and Maths chapters (Electrostatics, Magnetism, Newton's Laws, Solid State and 3D Geometry) are available as interactive notes books.
- **Sign-in** needs a Supabase project. Without one the app stops at a configuration message.
- Still to do from the PRD's release checks: the human spot check of questions, the real-phone test on an iPhone and an Android, and the AI cost check.
- A few small gaps between the web app and the API are listed in [STATUS.md](STATUS.md).

**Things to know before relying on it**

- **Human review is a hard requirement.** Lessons and questions are checked by code and a second model, but a person must approve each one. Lesson text is only format-checked, so its maths needs a human reader.
- **The Gemini free tier is small** (on the order of 20 requests a day per model) and may use submitted content to improve Google's products. It is fine for building and testing. A public launch needs a paid tier or another provider, which the `LLMClient` interface allows.
- **Legal review** of India's data-protection rules, and of the AI provider's terms for the intended users, is needed before any public launch.
- Claims about learning gain are deliberately absent. They need real students to be measured first.

**Next steps:** generate and review the remaining chapters and test on real phones.

---

## License

MIT. See [LICENSE](LICENSE).
