# Spec: identity_consent component

Source: `docs/PRD-v7.md` US-1, US-18, 2.3, 2.5, 2.11, 4.5, 4.7, 4.9, 4.10 and `docs/specs/00-overview.md`.
Code: `apps/api/identity_consent/`.

## 1. Objective

Own what a student agrees to, which subjects they study, how often questions appear, and their
right to take their data out or erase it. Sign-in itself (JWT check, student row creation) is
`common.auth.current_student_id`; this component builds on it.

Success means:

- Nothing else in the app works for a student until consent is recorded (`require_consent`).
- The consent record says which policy version was accepted, when, and that the student was told
  AI answers are made by Google Gemini and that what is sent to it may be used by Google.
- Subjects (Physics, Chemistry, Maths, Biology) can be set and changed.
- Question frequency can be set. "Off" is temporary: the server ends it, never the client.
- A student can export everything they own as JSON, and erase everything, with an audit entry for each.
- The student id always comes from the token. A `student_id` in a body, query or header changes nothing.

## 2. Commands

```
cd apps/api
uv run pytest tests -q -k identity_consent
```

Integration tests build a throwaway migrated database on the test server (real migrations, real
roles), point `APP_DATABASE_URL` at it as the app role, sign real JWTs and call the real app.

## 3. Structure

```
apps/api/identity_consent/
  policy.py       the consent text, versioned (data kept and why, Gemini notice)
  schemas.py      Pydantic request and response models
  profile.py      consent and subjects: reads and writes on the students row
  preferences.py  question frequency and the server-enforced temporary "off"
  deps.py         require_consent dependency
  data_rights.py  export, delete_student_everywhere, register_erasure_hook, audit write
  router.py       `router` (prefix /api/v1)
db/migrations/versions/0007_audit_log.py   audit.audit_log (see decisions)
apps/api/tests/unit/identity_consent/  apps/api/tests/integration/identity_consent/
```

## 4. Routes (all under `/api/v1`, all need a Bearer token)

| Method and path | Needs consent | Body | Response |
|---|---|---|---|
| `GET /consent` | no | | `{policy: {version, data_kept: [{item, why}], ai_notice}, consented: bool, consent: {policy_version, accepted_at, ai_processing_acknowledged} or null}` |
| `POST /consent` | no | `{policy_version, ai_processing_acknowledged: true}` | the `consent` object; 409 `policy_version_mismatch` if the version is not current; 422 if not acknowledged |
| `GET /subjects` | yes | | `{subjects: [...]}` |
| `PUT /subjects` | yes | `{subjects: [...]}` (subset of the four, no duplicates) | `{subjects: [...]}` |
| `GET /preferences` | yes | | `{question_frequency, saved_frequency, off_until}` |
| `PUT /preferences` | yes | `{question_frequency}` one of `after_few_lines`, `after_each_topic`, `after_section`, `off` | same as GET |
| `GET /me/export` | no | | `{exported_at, tables: {table: [row, ...]}}` |
| `DELETE /me` | no | | `{deleted: true, deleted_at, rows_deleted: {table: n}}` |

Errors use the shared shape. Missing consent: 403 `consent_required`.
Export and delete need no consent: the right to take data out or erase it never waits on it.

## 5. Design decisions

- **Consent lives on `students`** (`consent_version`, `consented_at`, `ai_consent`). No new column.
  `accepted_at` is server time. A newer policy version makes an old consent not count, so the
  student is asked again.
- **Question frequency.** The saved value (default `after_each_topic`) is in `students.preferences`.
  "Off" is stored as an override `{until, session_id}` next to it, never as the saved value. The
  effective value is "off" only while `now < until` and the linked study session (the student's
  newest active or paused one at the time) is still active or paused. `until` is capped at 4 hours
  so a student who never starts a session still gets questions back. The server computes this on
  every read; the client is never asked.
- **Export** walks every mapped student-owned model (the `students` row plus every table with a
  `student_id`), through `scoped()` inside `student_session`, so a new student table is exported
  without editing this component. Vector and generated search columns are left out (derived data).
- **Delete** runs in one transaction: erasure hooks, row counts, `DELETE FROM students` (the
  database cascades to every other table), then the audit entry. A failing hook rolls everything
  back. Deleting again is fine: the token makes a fresh empty student and that is erased.
- **Erasure hooks.** `register_erasure_hook(fn)`; `fn(session, student_id)` runs inside the delete
  transaction before the rows go, so a search index can drop its entries for that student.
- **Audit.** There was no audit table. Migration 0007 adds `audit.audit_log` in its own schema (so the
  `public` table list that the db tests pin does not change): `id`, `occurred_at`, `action`
  (`export` or `erase`), `details` (row counts only). No student id, no personal data. The app role can
  only INSERT; a trigger refuses UPDATE and DELETE for every role.
- No student id is ever read from the request. Routes take `student_id` only from `current_student_id`.

## 6. Boundaries

- Always: scope queries with `scoped()` inside `student_session`.
- Ask first: new tables beyond `audit.audit_log`; changing a policy version (everyone is asked again).
- Never: trust the client for the "off" expiry; put personal data in the audit log; read `student_id` from input.

## 7. Tasks (each: failing test first, then code, then commit)

1. Migration 0007 `audit.audit_log` + test harness (throwaway DB, signed JWTs).
2. Consent: GET and POST, policy text, `require_consent`.
3. Subjects: GET and PUT.
4. Preferences: question frequency with the server-enforced "off".
5. Export, with the audit entry.
6. Delete, erasure hooks, audit entry.
7. Cross-cutting: `student_id` in input is ignored. Review and simplify.

## 8. Public API for other components

```python
from identity_consent.router import router                  # mounted by app.py
from identity_consent.deps import require_consent           # Depends(...) returns the student id
from identity_consent.preferences import effective_question_frequency  # (engine, student_id) -> str
from identity_consent.data_rights import (register_erasure_hook, delete_student_everywhere)
```
