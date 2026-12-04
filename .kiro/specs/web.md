# Spec: web app (onboarding to first save)

Status: **draft, waiting for owner review.** Source: `docs/PRD-v7.md` US-1, 2.11, 2.12, 4.10;
`docs/specs/identity_consent.md`; `docs/ui/UI-SPEC.md`. Code: `apps/web/`.

## 1. Screens and order

The API needs a token for every call, so sign-in comes before consent.

| # | Route | Screen | Calls |
|---|---|---|---|
| 1 | `/` | Welcome | none |
| 2 | `/subjects` | Pick Your Subjects (choice kept in sessionStorage) | none |
| 3 | `/sign-in` | Sign in with Supabase Auth (method: **owner to choose**) | Supabase only |
| 4 | `/consent` | Consent: policy text from the API, one "I agree" button | `GET /api/v1/consent`, `POST /api/v1/consent` |
| 5 | (same screen, after agree) | Save subjects | `PUT /api/v1/subjects` |
| 6 | `/home` | Placeholder "You're set" until Milestone 3 | `GET /api/v1/subjects` |

**Changed since this draft:** the student now picks **one** subject, and Continue goes to that subject's
topics page (`/subjects/<subject>`), not to sign-in. Steps 3 to 6 are not wired into the flow yet; when they are,
decide where sign-in and consent sit relative to the topics page, and `PUT /subjects` sends a one-item list.

Returning student: sign in -> `GET /consent`. If `consented` is false (new policy version), show consent
again. Otherwise go to `/home`. If sessionStorage has no subjects, `/home` reads them from the API.

## 2. Consent screen

- Text comes only from `GET /consent`: each `data_kept` item with its `why`, then `ai_notice`.
  The web app never hardcodes policy text.
- "I agree" sends `{policy_version, ai_processing_acknowledged: true}`, using the version just shown.
- 409 `policy_version_mismatch`: fetch again and show the new text. 422: show the error.
- No agree, no save: subjects are sent only after the consent POST succeeds.

## 3. API calls

- One small client `lib/api.ts`. Every call sends `Authorization: Bearer <Supabase access token>`.
  Errors are read from the shared shape `{error: {code, message}}`.
- The browser calls the API through a Next.js rewrite: `/api/v1/*` -> `${API_URL}/api/v1/*`.
  Same origin, so the API needs no CORS change. `API_URL` is server-only.
- Client env: only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public by design).
  No secret ever reaches client code. The JWT secret stays on the API.
- 401: sign out locally and go to `/sign-in`. 403 `consent_required`: go to `/consent`.

## 4. States (every screen that calls the API)

| State | What the student sees |
|---|---|
| Loading | Skeleton of the card; button shows a spinner and is disabled |
| Error | Plain message from the API, plus "Try again" |
| Offline | "You're offline. Consent and saving need internet." Button disabled until back online. Uses `useOffline` / `online` events |
| Success | Next screen |

Nothing is queued for later while offline: consent must be given live.

## 5. Tests

- Vitest: api client (token header, error shape, 401 and 403 handling) against a fake `fetch`;
  consent screen renders API text, agree then save order, 409 refetch, offline message.
- Playwright: full flow against the **real API and real Postgres** (docker compose), signing in with a
  test token signed by the dev `SUPABASE_JWT_SECRET` (dev only, never in a production build).

## 6. Run with the API

`docker-compose.yml` gets an `api` and a `web` service, or the README documents running both by hand.
Proposal: README first (simpler), compose later with the Render deploy.

## 7. Boundaries

- Never: secrets in client code; cache API responses or tokens in the service worker; send subjects before consent.
- Ask first: any change to `apps/api` (none planned); the sign-in method.

## 8. Open questions for the owner

1. Sign-in method: email one-time code, Google, or phone OTP (paid SMS)?
2. Does `docs/ui/UI-SPEC.md` replace PRD 2.12 (Inter, black button, one blue accent) for all screens?
