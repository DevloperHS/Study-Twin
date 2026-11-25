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
