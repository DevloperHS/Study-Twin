# Status

Updated as work lands. Source: docs/PRD-v7.md, shared contracts: docs/specs/00-overview.md.
Test numbers are test functions in `apps/api/tests` (Hypothesis cases not counted). Last checked 2026-11-25.

| Component | Spec | Built | Unit tests | Integration tests |
|---|---|---|---|---|
| core | yes | yes | 97 | - (pure logic, no I/O) |
| db | yes | yes | 5 | 65 |
| llm | yes | yes | 27 | 4 (real Gemini, marked `gemini`) |
| identity_consent | yes | yes | 9 | 44 |
| content_topic | yes | yes | 27 | 40 |
| assessment | no | partly, not on `main` | - | - |
| learner_model | yes | yes | 19 | 38 |
| misconception | yes | yes | 8 | 43 |
| revision | yes | yes | 9 | 40 |
| events_audit | yes | yes | 15 | 65 |
| explain | yes | yes | 17 | 28 |
| search | yes | yes | 15 | 52 |
| content_build | yes | yes (1 of 12 Maths concepts generated, 0 approved) | 84 | 12 |
| web | no (`docs/ui/UI-SPEC.md` for onboarding and topics) | onboarding 1 and 2 (single subject), topics pages (Physics, Chemistry), Reader screen `/reader/<topic>` with Focus mode (Magnetism, Newton's Laws, The Solid State), PWA shell | 45 (Vitest) | 9 (Playwright, phone) |
| loop test and release checks | no | no | - | - |

Also: `common` (token check, error shape) has 5 integration tests; `app` has 4.

See BLOCKERS.md for what needs the owner.
