# Study Twin architecture

How the parts of Study Twin fit together, what each part owns, and how one answer moves through the system.
For the product itself see [PRD-v7.md](PRD-v7.md); for each module's routes and JSON shapes see [specs/](specs/).

## 1. The system at a glance

```mermaid
flowchart LR
  subgraph Phone["Student's phone (PWA)"]
    UI["Next.js app<br/>screens, KaTeX, 3D notes books"]
    SW["Service worker<br/>offline app shell + notes"]
    LS["localStorage<br/>lesson text, quiz runs waiting to send"]
  end

  subgraph Web["Next.js server"]
    LENS["/api/lens<br/>notes Lens 'Ask'"]
  end

  subgraph API["FastAPI service (apps/api)"]
    GATE["Token check + consent gate"]
    MODS["Modules<br/>assessment, learner model, misconception,<br/>revision, explain, search, behaviour, ..."]
    CORE["core/<br/>pure logic: scoring, BKT, forgetting, root cause"]
    LLM["llm/<br/>LLMClient, cache, limits, privacy guard"]
  end

  SUPA["Supabase Auth<br/>anonymous sign-in"]
  DB[("Postgres 16 + pgvector<br/>row-level security")]
  GEM["Google Gemini"]

  UI -- "Bearer JWT" --> GATE --> MODS
  MODS --> CORE
  MODS --> DB
  MODS --> LLM --> GEM
  UI --> LENS --> GEM
  UI <--> SUPA
  LENS -. "verifies user" .-> SUPA
  SW --- UI
  LS --- UI
```

There are three running pieces: the **web app** (a phone-first PWA), the **API** (all learning logic and all data),
and **Postgres**. Supabase is used only for sign-in, and Gemini only for explaining and drafting text.

## 2. Design rules that shape everything

| Rule | Why it matters |
|---|---|
| **Code grades, AI explains.** Scoring, mastery, forgetting, due dates and the root-cause walk are plain, tested code in `core/`. | A student's score is never a model's opinion. If Gemini is slow or out of quota, nothing about grading changes. |
| **`core/` has no I/O.** It imports nothing from the database, the AI client or any module. | The learning maths can be property-tested (Hypothesis) in isolation and rebuilt from saved answers at any time. |
| **Two locks on every student record.** Every query is scoped to the token's student in code, and Postgres row-level security is the second lock. | A bug in one layer cannot leak another student's data. |
| **The student id comes only from the token**, never from a request body. | A request cannot act as another student. |
| **Answer keys live in their own table** and reach no response before the attempt is submitted. | The answer cannot be read off the network tab. |
| **Only a person approves content.** Generated lessons and questions stop at `checks_passed`; students see only `approved`. | No AI-written question reaches a student unread. |
| **No personal data to the AI.** Names, emails and phone numbers are refused before any AI call (`llm/privacy.py`, and the same check in the Lens route). | Privacy by construction, not by policy. |
| **No secrets in the browser.** The Gemini key lives only on the API and the Next.js server, never in a `NEXT_PUBLIC_` variable. | A user cannot lift the key from the app. |

## 3. The web app (`apps/web`)

Next.js (App Router), TypeScript and Tailwind CSS, built phone first (360 px up).

| Area | Where | What it does |
|---|---|---|
| Screens | `app/` | Consent, subjects, home with *Due today*, learn (chapter, concept, quiz run), notes, revision, progress, study timer and its short note, settings with *Your Learning Style*. |
| API client | `src/lib/api.ts`, `api-types.ts` | Typed calls to the FastAPI service; the types are generated from the API's OpenAPI schema with openapi-typescript. |
| Session | `src/lib/session.ts` | Anonymous Supabase sign-in. No sign-in screen: the phone gets its own anonymous account. |
| Notes books | `public/notes/*.html`, built from `notes-src/` | Page-turning 3D books (Electrostatics, Magnetism, Newton's Laws, Solid State, 3D Geometry) with live sliders and figures. |
| Lens | `app/api/lens`, `src/lib/lens-server.ts` | Explains a selected word or line from **that chapter's own text only**, streamed and labelled "AI explanation". |
| Behaviour signals | `src/behaviour/` | Records which notes pages were opened and for how long, and how long each quiz answer took; shapes the chapter quiz from them. |
| Offline | `public/sw.js`, `src/lib/offline.ts` | Caches the app shell and opened pages (at most 40, oldest dropped). Never caches API calls, answer keys or tokens. |
| Short note PDF | `src/lib/shortNotePdf.ts`, `pdfLayout.ts` | Exports the session short note as Markdown or a PDF in which no section splits across pages. |
| Wipe | `src/lib/wipe.ts` | "Sign out of this phone" and "Delete my data" clear every cache and stored item. |

## 4. The API (`apps/api`)

FastAPI with Pydantic v2, SQLAlchemy 2 and Alembic. Every route is under `/api/v1`. All routes except `/health` need a
Supabase JWT, and every content route also needs consent (the `gate` dependency in `app.py`).

```mermaid
flowchart TB
  subgraph Routers["Feature modules (each has router + store + schemas)"]
    IC["identity_consent<br/>consent, subjects, export, delete"]
    CT["content_topic<br/>format, validator, importer, read routes"]
    AS["assessment<br/>diagnostic, topic test, chapter quiz"]
    LM["learner_model<br/>mastery, concept states"]
    MC["misconception<br/>wrong beliefs, challenge, root cause"]
    RV["revision<br/>due today, refreshers, chapter sets"]
    EX["explain<br/>select to explain"]
    SE["search<br/>notes, doubts, short note, hybrid search"]
    BH["behaviour<br/>signals, per-chapter profile"]
    VI["visuals"]
    EV["events_audit<br/>events, timer, reports, AI call log"]
  end
  CORE["core/ (pure)<br/>scoring · bkt · forgetting · concept_state<br/>beliefs · root_cause · refresher · number_mistakes"]
  LLM["llm/<br/>client · gemini · cache · limits · privacy · calls"]
  DBL["db/<br/>models · migrations · RLS · scope · grading"]
  COMMON["common/<br/>token check, error shape"]

  Routers --> CORE
  Routers --> DBL
  EX --> LLM
  SE --> LLM
  Routers --> EV
  Routers --> COMMON
```

| Layer | Owns |
|---|---|
| `common/` | Token verification (HS256 secret or JWKS) and the single error shape `{"error": {"code", "message"}}`. |
| `core/` | Bayesian Knowledge Tracing, the forgetting estimate, concept states (Not seen, Shaky, Understood, Solid), scoring, wrong-belief evidence, the root-cause walk (up to 3 prerequisite levels), refresher choice. |
| `db/` | Models, Alembic migrations, row-level security policies, per-student scoping helpers, and the `answer_key_for()` grading lookup. |
| `llm/` | One provider-independent `LLMClient`, the Gemini client, a shared answer cache, per-student limits, the privacy guard and the `ai_calls` log. Swapping provider means one new client class. |
| `events_audit/` | The append-only `learning_events` table. Every module writes events through it. |

## 5. Data

Postgres 16 with pgvector, started by `docker-compose.yml` (port 54329).

- **Content:** concepts with prerequisites, lesson blocks, questions, and answer keys in a separate table. Every item has a
  status: `draft` → `checks_passed` → `approved` (by a person) or `pulled`.
- **Student evidence:** attempts and answers, concept mastery, wrong-belief hypotheses and challenges, revision schedule,
  saved notes and doubts, behaviour signals.
- **Events:** append-only `learning_events` (lesson opened, explain requested, question answered, session started/ended,
  refresher shown, diagnosis challenged, ...). The learner model can be rebuilt from these saved answers.
- **Search:** saved notes are embedded (pgvector, HNSW index) and also indexed for full-text search; the two are combined
  into one hybrid ranking over notes, concepts, lessons and the student's own past mistakes.

Migrations are applied by the owner role only. The app connects as a separate, less-privileged role that row-level
security applies to.

## 6. One answer, end to end

```mermaid
sequenceDiagram
  participant P as Phone (PWA)
  participant A as API
  participant C as core/ (pure)
  participant D as Postgres

  P->>A: POST answer (Bearer JWT)
  A->>A: verify token, check consent, student id from token
  A->>D: answer_key_for(question)  (never sent to the phone first)
  A->>C: score answer
  A->>C: update mastery (BKT) and concept state
  A->>C: wrong belief? walk prerequisites for the root cause
  A->>D: save attempt, mastery, belief evidence, event
  A->>C: forgetting estimate → next due date
  A-->>P: result, concept state, "Why this?" reason
```

The AI is not in this path at all. Gemini is called only when the student taps *explain*, asks the Lens, or when the
content pipeline drafts new material.

## 7. The learning loop

```
Assess → Overview → Learn → Interact → Test → Diagnose → Revise → Progress
   ↑                                                                  │
   └──────────── every step writes evidence into the learner model ←──┘
```

1. **Assess:** a 3-question diagnostic (skippable, shown as a first guess).
2. **Learn and interact:** lessons and 3D notes; select any text to explain it; save notes and doubts.
3. **Test:** a topic test with transfer, true-grasp and misconception questions, graded by code.
4. **Diagnose:** wrong beliefs shown as hypotheses with evidence and confidence, with an "I disagree" action, and a
   root-cause walk to the prerequisite that actually broke.
5. **Revise:** *Due today* from the forgetting estimate; at most 2 refreshers per session, each with a "Why this?" reason
   built from real attempts.
6. **Behaviour tailoring:** reading time and quiz timing are kept as signals against the student's own baseline. They shape
   which quiz questions come next and are shown back in *Your Learning Style*. They never change a score or a concept state.

## 8. Content pipeline

```mermaid
flowchart LR
  G["content_build/run.py<br/>Gemini drafts"] --> K["Checks<br/>sympy numbers · pint units ·<br/>second model solves blind"]
  K --> F["content/&lt;subject&gt;/&lt;chapter&gt;/*.json<br/>status: checks_passed"]
  F --> H["A person reviews<br/>sets approved"]
  H --> I["content_topic.importer<br/>(cannot set approved itself)"]
  I --> D[("Postgres")]
```

The notes books follow a separate path: `notes-src/<book>/` (model, figures, pages, terms) plus a shared template are built
by `node notes-src/build.mjs` into `apps/web/public/notes/*.html`, and `node notes-src/check.mjs` runs the numeric checks
on every figure.

## 9. Testing

| Level | Tool | Runs against |
|---|---|---|
| Pure logic | pytest + Hypothesis property tests | `core/` only |
| Backend integration | pytest | A real Postgres (throwaway migrated database per module) and real signed JWTs. No mocks of our own code. |
| Real AI | pytest, marked `gemini` | The real Gemini API, a few calls, skipped without a key. |
| Web unit | Vitest | Components and libraries. |
| End to end | Playwright | The real stack at 360, 390 and 1280 px, including the full learning-loop test. |

## 10. Running it

| Piece | Command |
|---|---|
| Database | `docker compose up -d` |
| API | `cd apps/api && uv sync && uv run --env-file ../../.env alembic upgrade head && uv run --env-file ../../.env uvicorn app:app --port 8000` |
| Web | `cd apps/web && npm install && npm run dev` |

Full setup, environment variables and the local development token are in the [README](../README.md).
