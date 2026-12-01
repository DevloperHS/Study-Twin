# Study Twin web app

Next.js (App Router, TypeScript, Tailwind) PWA. Phone first.

## Run

```bash
cd apps/web
npm install
npm run dev          # http://localhost:3000
```

## Checks

```bash
npm run check        # lint + type-check + unit tests (Vitest, Testing Library)
npx playwright install chromium   # once
npm run test:e2e     # builds, starts on :3200, runs the phone flow in Playwright
```

## Production settings

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are required in production builds. Without them
  every call fails with `not_configured`; only `npm run dev` falls back to the team's dev project.
- Students see plain error messages. The failing request and the developer fix (env names, project ref) are
  shown only in development builds, under "Developer details".
- Headers (`next.config.ts`): a Content-Security-Policy for the app and a separate one for `public/notes/*`,
  `Permissions-Policy`, and HSTS in production. The CSP keeps `'unsafe-inline'` for scripts and styles: nonces
  would need every page rendered per request (no prerendered pages or offline shell), and KaTeX sets inline styles.

## Motion

Tokens (durations, easings, distances) and every keyframe live in `app/globals.css` (`--motion-*`). Utilities:
`motion-enter` (screens, messages), `motion-stagger` (lists), `press` / `press-fade` (press feedback),
`skeleton` (loading), `progress-fill` (bars, set `transform: scaleX()`), `motion-pop` / `motion-nudge` (answer
feedback), `motion-sheet-in` / `motion-sheet-out` / `motion-scrim-out` (bottom sheets). Motion uses only
transform and opacity. With reduced motion nothing moves and changes are instant. Script that waits for an
animation reads the same tokens through `src/lib/motion.ts`.

## Where things are

| Path | What |
|---|---|
| `app/theme.css` | All design tokens (colours, radii, shadows, fonts). Source: `docs/ui/UI-SPEC.md` |
| `app/layout.tsx` | Poppins and Roboto through `next/font`, metadata, service worker registration |
| `app/page.tsx` | Onboarding 1, Welcome |
| `app/subjects/page.tsx` | Onboarding 2, Pick Your Subject (one subject, radio group) |
| `app/subjects/[subject]/page.tsx` | Topics for one subject (`/subjects/physics`, ...) |
| `app/reader/[slug]/page.tsx` | Reader screen: notes in an iframe, `?page=N` → `#pageN`, Focus mode (`components/NotesReader.tsx`) |
| `src/data/physics-topics.ts`, `src/data/chemistry-topics.ts` | Topic lists per subject (types in `src/data/topic-types.ts`). Add a topic here |
| `public/notes/` | Notes pages shown in the reader, with their libraries (see `public/notes/README.md`) |
| `lib/topics.ts` | Which subject has which topic list (others show "Topics coming soon"), Reader URLs |
| `app/consent/page.tsx` | Placeholder until the consent screen is built (not linked from the flow for now) |
| `lib/copy.ts` | Screen text |
| `lib/subjects.ts` | Subject ids (match the API), labels, exam tags |
| `app/manifest.ts`, `public/sw.js` | PWA manifest and service worker (production builds only) |

The service worker caches only same-origin pages and static files. It never caches API calls,
anything sent with an `Authorization` header, answer keys or grades.
