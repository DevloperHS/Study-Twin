# Study Twin web app: features

Every screen calls the real API (`apps/api`) through one typed client, `src/lib/api.ts`. The types come from
the API's OpenAPI schema (`src/lib/api-types.ts`). No screen uses demo or made-up data.

Status: **done** = built on a real API route and tested. **blocked** = the API has no route for it yet.
There are no **mock** screens.

Tested with Playwright on a phone screen of 390 × 780 (`e2e/app.spec.ts`). Each screen is checked for
console errors and sideways scroll. The tests use responses recorded from the real API
(`e2e/fixtures/api.json`, made by `e2e/record-fixtures.mjs`). With `E2E_API_TOKEN` set, they run against
a local API instead. All 10 pass in both modes.

## Sign-in

There is no sign-in screen. On first use the app starts an anonymous Supabase session
(`signInAnonymously`, project `ewxqfduojkefwbxperjo`), and every call sends that session's token.
This needs three things:

1. `NEXT_PUBLIC_SUPABASE_ANON_KEY` set in the root `.env` (see `.env.example`; `apps/web/next.config.ts` loads it). Without it, screens show "Not connected yet".
2. Anonymous sign-ins turned on in Supabase (Authentication → Providers).
3. The API's `SUPABASE_JWT_SECRET` set to the project's JWT secret.

## Screens

| Route | Screen | API | Status |
|---|---|---|---|
| `/subjects` | Pick one subject | — (kept on the phone, sent after consent) | done |
| `/consent` | What is kept and why, "I agree" | `GET/POST /consent`, `PUT /subjects` | done |
| `/home` | Home: links to every feature | — | done |
| `/settings` | Subject, question frequency, download my data, delete my data (with confirm) | `GET/PUT /subjects`, `GET/PUT /preferences`, `GET /me/export`, `DELETE /me` | done |
| `/learn` | Chapters of the subject | `GET /subjects/{slug}/chapters` | done |
| `/learn/chapter/[id]` | Chapter overview, topics, prerequisite map | `GET /chapters/{id}`, `GET /graph/{chapter_id}` | done |
| `/learn/concept/[id]` | Lesson reader: blocks with ids, KaTeX formulas, approved content only | `GET /concepts/{id}`, `GET /concepts/{id}/lesson` | done |
| ↳ tap to explain | Tap a word, formula, sentence or the whole idea → bottom sheet labelled "AI explanation" or "Reviewed by a person", source blocks, Simpler / Show steps / Give an example / Save as note. Tap only, never long-press. Offsets are sent as code points. | `POST /explain`, `POST /notes` | done |
| ↳ pencil mode | Pen button: circle or underline words. Sent as a `line` selection, first line only (a hint says so), at most 600 characters. The mark clears after the answer. | `POST /explain` | done |
| ↳ refreshers | At most 2 quick refreshers of weak earlier topics, during a study session | `GET /revision/refreshers` | done |
| ↳ report a problem | On every lesson (choose the block), explanation and diagnosis | `POST /reports` | done |
| ↳ learning signals | `lesson_block_opened` once per block seen, sent in batches | `POST /events` | done |
| `/notes` | Saved notes with their source, edit, delete (confirm); search with subject, chapter and type filters | `GET/POST/PATCH/DELETE /notes`, `GET /search` | done |
| `/revision` | Due today, "Why is this here?", check yourself | `GET /revision/due`, `GET /revision/why/{id}`, `POST /revision/review` | done |
| `/revision?chapter=[id]` | One chapter's revision set: weak topics, missed questions, repeating mistakes, notes | `GET /revision/chapters/{chapter}` | done |
| `/progress` | Where each topic stands: Not seen / Shaky / Understood / Solid. Diagnosis, "That's not what I think". No points, streaks or badges. | `GET /learner/map`, `GET /diagnosis`, `POST /diagnosis/beliefs/{id}/challenge` | done |
| `/progress/concept/[id]` | One topic's evidence, possible wrong ideas, prerequisite check (fix the earlier topic now or carry on) | `GET /learner/concepts/{id}`, `GET /diagnosis/root-cause/{id}`, `POST …/choose` | done |
| `/timer` | Study timer: goal, 15–60 minutes, pause, resume, end. "In-app focus aid only." | `POST /sessions`, `GET /sessions/current`, `POST /sessions/{id}/pause|resume|end` | done |
| `/subjects/[slug]`, `/reader/[slug]` | 3D notes books (unchanged; no explain or pencil inside them) | — | done |
| Diagnostic quiz | First quiz that places the student | **none** | blocked |
| Answer a question | Questions inside lessons (the "question frequency" setting) | **none** | blocked |
| Topic test | 3 questions per topic; the next topic waits for it (PRD §4) | **none** | blocked |

## Blocked: routes the API needs (for Harsh)

The `attempts` table and the question content exist, but no route serves questions or grades answers. Suggested routes:

- `GET /api/v1/diagnostic/{subject}` — the diagnostic questions, without answer keys.
- `GET /api/v1/concepts/{id}/questions?purpose=practice|topic_test` — questions for a topic, without answer keys.
- `POST /api/v1/attempts` — `{question_id, response, confidence, response_ms, hints_used, session_id}` → graded on the server: `{is_correct, score, feedback, learner state change}`.
- `GET /api/v1/concepts/{id}/topic-test` and `POST /api/v1/concepts/{id}/topic-test/resume` — the test state, so it resumes after the app closes.
- A way to tell whether the next topic is open (topic test done).

Once these exist, "Report a problem" also goes on every question (`target_type: "question"` is already in `POST /reports`).

## Notes on the API

- Content routes take the lowercase subject slug (`maths`). `PUT /subjects` takes the name (`Maths`).
- `GET /revision/chapters/{chapter}` takes the chapter's stored name (`differentiation`), not the chapter id that the content routes give. The app reads the name from `GET /learner/concepts/{id}` of the chapter's first topic. A `chapter` field in `GET /chapters/{id}` would make this simpler.
- `POST /reports` needs a `target_id` for every type except `other`.
- All content in the repo is still `draft`, so the real API shows no chapters until content is approved.

## Offline

- The app shell and every app route are cached by the service worker (`public/sw.js`). API calls and anything with an `Authorization` header are never cached.
- Opened lessons and saved notes are kept on the phone (`src/lib/offline.ts`, localStorage) and shown with "You're offline. Showing the copy saved on …".
- Explain, search, revision, progress, the timer, settings and tests say "Needs internet" when offline.

## Visuals (interactive lesson blocks)

Lessons can contain `interactive` blocks (six human-built widgets and the concept map, code in `src/visuals/`).
`components/app/LessonReader.tsx` renders them with `LazyInteractiveBlock`, which loads a widget only when it is needed.
`src/visuals/net.ts` is their only link to the app: it reuses the shared API client (so they carry the same Supabase token)
and the learning-signal queue. `/visuals` is a gallery of every widget with sample data (`?only=<widget id>`, `?plan=shaky|expose|solid`).

## Assessment (questions, one at a time)

| Route | Screen | API |
|---|---|---|
| `/test?concept=<id>` or `?chapter=<id>`, then `?run=<id>` | Topic test, then its summary (passed, carried forward, next topic) | `POST /assessment/tests`, `GET/POST .../tests/{run}`, `.../answers` |
| `/diagnostic?chapter=<name>&subject=<s>&cid=<chapter id>`, then `?run=<id>` | Three quick questions (skippable) and a first guess | `/assessment/diagnostics...` |
| `/root-check?concept=<id>`, then `?run=<id>&concept=<id>` | Short checks on what a topic builds on; the result stays on the topic's progress page | `/assessment/root-checks...` |

`components/app/RunPlayer.tsx` plays any run. The address carries the run id, so a reload or a closed app resumes it, and
Home lists unfinished runs under "Carry on" (`GET /assessment/runs/in-progress`). Entry points: the lesson's last button and
its quick checks (set by the student's question frequency), the chapter's "Start with 3 quick questions", and the
topic's root-cause section. The old "Practise" screen is not ported: Revision already does the same self-marked review.
Pure logic is in `src/lib/assess.ts` and `src/lib/summaries.ts` (tests: `tests/assess.test.ts`, `tests/summaries.test.ts`, `tests/RunPlayer.test.tsx`).
