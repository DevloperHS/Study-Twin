# Backend fixes for review (apps/api)

Ready-to-apply patches for bugs found in a review. `apps/api` itself is not changed on this branch: the backend
owner reviews and applies them. Each patch has its own tests; together they change 10 files (+200 / -18 lines). With them applied, the full API suite gives
944 passed and 2 failed; those 2 (`tests/integration/common/test_auth.py`) fail the same way without the patches.
`ruff` reports the same 89 findings as before (none new).

```bash
git am --keep-cr docs/backend-fixes/*.patch   # apply all, as separate commits (--keep-cr: some API files use CRLF)
cd apps/api && uv run --env-file ../../.env alembic upgrade head   # patch 0003 adds migration 0009
uv run --env-file ../../.env pytest -q
```

| Patch | Review item | What it fixes |
|---|---|---|
| 0001 | #2 Export incomplete | `/me/export` walked only the ORM models, so `events_audit.event_batches` and `events_audit.session_clock` were missing. Now exported as `"<schema>.<table>"`. Erasure already reached them (ON DELETE CASCADE). |
| 0002 | #7 Root check reused forever | A finished root-cause walk is replaced by a fresh one after two new wrong attempts on the concept since it started. An unfinished walk is still resumed, so no check result is lost. |
| 0003 | #6 Answer keys readable | Migration 0009: the app role has no grant on `answer_keys`; grading reads one approved question's key through `answer_key_for(question_id)` (SECURITY DEFINER). |
| 0004 | #3 Account left after delete | `DELETE /me` also deletes the Supabase Auth account through the Admin API when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set (server only). Best effort after the erase commits; never fails the request. |
| 0005 | #4 JWKS | The auth module's docstring still said HS256 only; `verify_token` already supports `SUPABASE_JWKS_URL`. Docs only. |
| 0006 | — | Lint for 0001 and 0002. |
| 0007 | Migrations stop at 0009 | Patch 0003 is already in `apps/api` (merged with main), and main also added `0009_assessment.py`. Both say revision `0009` after `0008`, so `alembic upgrade head` fails with "Multiple head revisions". This renames the answer-keys migration to `0011` (after `0010`). Checked on Postgres 16: upgrade head, content import, downgrade 0010, upgrade head; API suite 1241 passed, the same 2 `test_auth.py` failures. Apply this one alone: `git am --keep-cr docs/backend-fixes/0007-*.patch`. |

## Review items checked and not changed

- **#3, raw student UUID in AI rate-limit counters:** not the case. `events_audit.limit_counters` keys use the salted
  anonymous id (`llm.limits`, `ANON_ID_SALT`).
- **#3, old token recreates a student:** by design and tested (`test_the_old_token_after_delete_makes_a_fresh_empty_student`):
  it gets a fresh, empty student, never the old data. With 0004 the account's refresh tokens stop working; an
  unexpired access token (at most about an hour) can still create that empty student once.
- **#4, JWKS not supported:** `verify_token` supports it (HS256 with `SUPABASE_JWT_SECRET`, else ES256/RS256 with
  `SUPABASE_JWKS_URL`). Note: if both are set, only the secret is used.
- **#5, CORS:** the web app never calls the API across origins. The browser calls `/api/v1` on the web app's own
  origin and `next.config.ts` forwards it to `NEXT_PUBLIC_API_URL`, so no CORS middleware is needed.
- **#1, shared-browser leak:** fixed in the web app (no TanStack Query or IndexedDB exist). Settings has "Sign out of
  this phone", which signs out everywhere and clears local copies, settings and service-worker caches; "Delete my
  data" does the same after `DELETE /me`.
