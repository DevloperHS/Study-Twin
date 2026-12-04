# Status

Updated as work lands. Source: docs/PRD-v7.md, shared contracts: docs/specs/00-overview.md.
Test numbers are test functions in `apps/api/tests` (Hypothesis cases not counted). Last checked 2026-11-25. Deployed on Render with Supabase (checked 2026-12-05).

| Component | Spec | Built | Unit tests | Integration tests |
|---|---|---|---|---|
| core | yes | yes | 97 | - (pure logic, no I/O) |
| db | yes | yes | 5 | 65 |
| llm | yes | yes | 27 | 4 (real Gemini, marked `gemini`) |
| identity_consent | yes | yes | 9 | 44 |
| content_topic | yes | yes | 27 | 40 |
| assessment | no | yes (diagnostic, topic test, root check routes; used by the web app) | see apps/api/tests | see apps/api/tests |
| learner_model | yes | yes | 19 | 38 |
| misconception | yes | yes | 8 | 43 |
| revision | yes | yes | 9 | 40 |
| events_audit | yes | yes | 15 | 65 |
| explain | yes | yes | 17 | 28 |
| search | yes | yes | 15 | 52 |
| content_build | yes | yes (one Maths chapter generated; 4 of its concepts approved in the live database, the files in the repo are `checks_passed`) | 84 | 12 |
| web | no (`docs/ui/UI-SPEC.md` for onboarding and topics) | onboarding 1 and 2 (single subject), topics pages (Physics, Chemistry), Reader screen `/reader/<topic>` with Focus mode (Magnetism, Newton's Laws, The Solid State), PWA shell; API screens (lessons, revision, progress, notes, timer); diagnostic, topic test and root check graded by the API (`/learn/chapter/[id]/check`, `/learn/concept/[id]/test`, `/progress/concept/[id]/root-check`); interactive lesson widgets (6, no new dependencies) | 287 (Vitest, 29 files) | 33 (Playwright, phone) |
| loop test and release checks | no | no | - | - |

Web: Vitest and Playwright counts last checked 2026-11-30 (Playwright: 32 pass; the Magnetism notes page-11 width check fails by 1 px here, the same on the commit before this work).

Also: `common` (token check, error shape) has 5 integration tests; `app` has 4.

See BLOCKERS.md for what needs the owner.
