# Spec: web visuals (interactive widgets, personalised animations, concept map)

Source: `docs/PRD-v7.md` (2.15, 2.12, 2.8, 4.4, 4.9, 4.10). Code: `apps/web/src/visuals/`, the gallery route
`apps/web/src/app/visuals/`. Related: `visuals.md` (API half: block payload, plan, concept map, signal), `web.md`,
`content_topic.md`. Widget parameter schemas: `content/schema/widgets/`.

## 1. Objective

Show small, human-built widgets inside lessons that a student can drag, tap, step through or rotate, play them the way the
learner model says (code decides, never the AI), and show a tappable concept map. Success means:

- A lesson block of kind `interactive` renders one of six widgets chosen by id, with parameters checked against that
  widget's schema first. Nothing from content is ever run as code or markup.
- Every number a widget shows is computed by the widget's own maths.
- Every widget has a plain-text description, a static fallback (steps) and works with the keyboard and by tap.
- Widgets are loaded on demand: none is in a first-screen bundle; each is far under 60 KB compressed (three.js excluded,
  loaded only for a 3D picture).
- Reduce motion: nothing plays by itself; the static steps come first.

## 2. Layout

```
apps/web/src/visuals/
  validate.ts            tiny JSON Schema subset checker (no eval, no new Function)
  schemas.ts             WIDGET_IDS and the typed params schema of each widget (single source of truth)
  plan.ts                parsePlan (API plan -> Plan), mergeParams (start overrides over params)
  registry.ts            widget id -> dynamic import (one chunk per widget)
  InteractiveBlock.tsx   validates, fetches the plan, loads the widget, falls back; reason text under it
  LazyInteractiveBlock.tsx  what the lesson reader imports (next/dynamic); maps the lesson route's payload
  report.ts              widget_interacted signals (summed, sent after 1.5 s quiet / on hide / on unmount)
  motion.ts, ui.tsx, shell.tsx   Reduce motion hook, 44 px controls, widget frame
  samples.ts             sample blocks, sample map and sample plans (gallery and tests)
  shared/rotate3d.ts, shared/Viewer3D.tsx   unclamped rotation state; the lazy three.js view
  concept-map/ tangent-explorer/ chain-rule-viewer/ field-viewer/ molecule-viewer/ step-animation/
     schema.ts  math.ts|graph.ts|steps.ts|player.ts  Widget.tsx   (Widget.tsx is the only React part)
apps/web/src/app/visuals/page.tsx     /visuals: every widget with sample params, no API needed
content/schema/widgets/<id>.params.schema.json   generated from the typed schemas
tests: apps/web/tests/visuals/*.test.ts (Vitest), tests/e2e/visuals/*.spec.ts (Playwright)
```

Edits outside these folders (both additive): `apps/web/src/components/BlockCard.tsx` (3 lines: render
`LazyInteractiveBlock` for kind `interactive`), `apps/web/src/lib/events.ts` (the signal type `widget_interacted`).
Dependencies added: `d3-force` (concept map layout), `three` (3D views, dynamic import only), their types.

## 3. Contract with the API (docs/specs/visuals.md)

- Lesson route: a block with `kind: "interactive"` has `body` (the caption) and `interactive: {widget, params, caption,
  description, fallback: {steps, image_ref}}`. `toInteractiveBlock` shapes it; the block `id` is the id the plan route
  and the signal use. A payload that does not fit shows the caption only.
- Plan: `GET /api/v1/visuals/blocks/{block_id}/plan` returns `{variant, start, pace, steps_on, reason}`. `parsePlan`
  clamps it: `pace` slow, normal, fast becomes 0.5, 1, 1.5; `start` (null or parameter overrides) is merged over the
  block's `params` and checked against the schema again, and ignored when it does not fit; `reason` is shown as text under
  the widget behind the button "Why am I seeing this version?". If the plan cannot be fetched the default plan (normal
  pace, steps off) is used, so the widget always works. Plans are never cached by the service worker.
- Concept map: `GET /api/v1/visuals/concept-map?chapter_id=&subject=`, parameters of the built-in widget
  `core.concept-map`: optional `chapter` (slug or id) and `subject`. One adapter file (`concept-map/data.ts`) holds the data
  call; the flag `USE_V1_ROUTE` switches it to the older `GET /graph/{chapter_id}` + `GET /learner/map` (merged by
  `mergeGraphAndMap`, which the unit tests cover).
- Signal: `widget_interacted` with `details` `{widget, block_id, action, count}` through the existing events client;
  actions `changed_param`, `stepped`, `rotated`, `reset`, `finished`. Signals only: nothing reads them to change a state.
- Schemas: the API checks content with `content/schema/widgets/<id>.params.schema.json` and a strict JSON Schema subset.
  The typed schemas stay inside that subset (type, enum, minimum, maximum, minItems, maxItems, items, properties, required,
  additionalProperties, pattern, maxLength; annotations). `maths.tangent-explorer` keeps the API's seed keys
  (`function`, `x`, `h`) and adds `lnx`. `core.concept-map` is built in on the API side: it has a typed schema here and, on
  purpose, no file (an API test refuses one). All five files load in the API loader without issues.

## 4. Widgets

| Id | Params (all ranges fixed) | What the student can do |
|---|---|---|
| `core.concept-map` | `subject?`, `chapter?` (slugs) | 2D map (d3-force, computed once, same result every time), drag and pinch/wheel/buttons to pan and zoom, tap a node for name, state, link to its lesson ("Open overview") and Why this?; arrow keys move between nodes, Enter opens. List view. "3D view" loads three.js and rotates 360 degrees by drag and by arrow keys; the concept list is shown below it |
| `maths.tangent-explorer` | `function` x2 x3 sinx ex lnx, `x` -3..3, `h` 0.001..2 | change function, move the point (drag or slider), h slider, Halve h; secant, tangent, and the derivative curve drawn under it with both slopes marked; steps |
| `maths.chain-rule-viewer` | `outer` sin square exp cube, `inner` x2 two_x_plus_1 x3, `x` -2..2 | step through name the parts, outer derivative, inner derivative, multiply, numeric check; the part in play is highlighted (bold, underline, grey ground) |
| `physics.field-viewer` | `charges` 1..3 of `{x, y, q}` (x, y -4..4, q in -2, -1, 1, 2), `show_equipotentials` | field lines and equipotentials, drag a charge or use its sliders, flip sign, add or remove, tap (or arrow keys) to probe the field vector |
| `chem.molecule-viewer` | `shape` linear, trigonal_planar, tetrahedral, trigonal_bipyramidal, octahedral, square_planar | rotate 360 degrees by drag or arrow keys, tap an atom (or choose from the list) for its hybridisation note, reset view |
| `bio.step-animation` | `process` replication, transcription, cut_and_join | play, pause, step, back, restart, speed 0.5 to 2; steps listed |

Maths is plain code and is tested against numeric differentiation, superposition and geometry (section 8). Texts that
explain are written by people in `math.ts` / `steps.ts`; the only strings from content are the caption and description,
shown as text.

### 4.1 Personalisation (what a widget reads from the plan)

| Plan field | Effect |
|---|---|
| `steps_on` | the "Show the steps" panel starts open (chain rule: step through; others: the worked list). The student can always toggle it. The molecule viewer also opens on the central atom |
| `pace` | the step animation starts at the nearest of 0.5, 1, 1.5, 2. The student can always change it |
| `start` (overrides) | merged over `params` before the widget gets them (a starting case that exposes a belief, for example `h` 1.5). The chain rule viewer also shows the common slip (outer derivative alone, with its number) whenever an override was applied |
| `variant`, `reason` | `reason` is shown under the widget; the variant is not used to change content |

## 5. InteractiveBlock

1. `widget` must be a known id and `params` must pass its schema, else the static fallback with a short note.
2. The plan is fetched (or given by the caller, as the gallery does). Overrides are merged and re-checked.
3. The widget chunk is imported only when the block is within 300 px of the screen. If the import fails (offline before it
   was opened), the static fallback shows with "could not load".
4. Reduce motion: the static fallback (description, steps) shows first with the button "Open the interactive version". The
   widget then opens with `reducedMotion` true: no autoplay, the step animation shows Step and no Play.
5. Caption under the widget; the plan's reason behind a button.

## 6. Look and feel and accessibility

White ground, black text, Inter. The single blue accent is used only for the tracked number (secant slope, field strength,
the answer of the chain rule). State on the concept map is a fill pattern (dashed outline, hatch, dots, solid), a text label
on the node, and a "carried forward" outer ring plus the words; nothing relies on colour. Controls are at least 44 px,
labelled, keyboard operable, with no hover and no long press. The map nodes are at least 44 px tall at the default zoom
(the map is panned, not shrunk). Motion: widget animations are the lesson and obey Reduce motion; UI motion is none.
Each widget has a description (`aria-describedby`), the 3D views have `role="application"` with arrow-key rotation and a text
equivalent (atom list, concept list). Canvas and SVG pictures that take pointer drags use `touch-action: none`, so a page
scroll that starts on them does not scroll the page; the controls around them do.

## 7. Performance, offline, security

- Budgets (measured on the production build, gzip of the real responses, see section 9): each widget under 60 KB without
  three.js; three.js only for the molecule viewer and the concept map's 3D view; first-screen JavaScript recorded and
  guarded for the gallery shell, the lesson screen and sign-in; no widget chunk in an ordinary first screen.
- Drawing: the 3D views draw only when something changes; the field canvas redraws on change; the concept map layout is
  computed once.
- Offline: the service worker already stores `/_next/static` files on use and the page shell, and the page precaches the
  files it loaded. A widget chunk is therefore stored only after it was opened (that is, for opened lessons only); a widget
  never opened shows its static steps offline. Plans, signals, tests and answers are never stored (`sw-rules.js` is
  unchanged: `/api/v1/visuals/*` and `/events` classify as "never").
- Security: no `eval`, `new Function`, `dangerouslySetInnerHTML` or string-to-code anywhere. The schema validator is a small
  interpreter of data. A schema `pattern` is used as a `RegExp` on a string, never as code. Content strings are rendered as
  text. Unknown keys in params are refused.

## 8. Tests (no mocks or fakes)

Vitest (`apps/web/tests/visuals`): schema accept and reject over generated values (200 per widget, seeded), the schema files
equal the typed schemas, derivatives against numeric differentiation, secant limit, chain rule against numeric differentiation
for all 12 compositions, field superposition, E equals minus grad V, field line and equipotential geometry, molecule bond angles
and balance, layout determinism and focus movement, the step animation player and scenes, rotation (a full 360 degrees), plan
parsing and merging, the lesson payload mapping.

Playwright (`tests/e2e/visuals`, config `playwright.config.ts`, three viewports 360x800, 390x844, 1280x800, real production
build, Chromium with software WebGL): the widget specs; `gallery.spec.ts` (renders every widget, no sideways scroll, 44 px
targets, axe WCAG 2.1 A and AA on the page and on each widget in several states, params the schema refuses); `reduced-motion.spec.ts`;
`offline.spec.ts`; `budget.spec.ts`; `perf.spec.ts` (throttled 4G, 4x CPU slowdown). Real stack (`real/*.real.ts`, own config, own harness
that imports interactive content with the real importer into a throwaway Postgres database and serves the real API): the lesson
route's block renders, the plan route's reason text, the signal accepted, the concept map from the real route.

Run: from `apps/web`,
`npx playwright test -c ../../tests/e2e/visuals/playwright.config.ts` (add `E2E_DEV=1` for a fast `next dev` loop; the offline,
budget and perf specs need the production build). Real stack:
`TEST_DATABASE_URL=postgresql+psycopg://studytwin:studytwin@localhost:54500/studytwin_test npx playwright test -c ../../tests/e2e/visuals/real/playwright.real.config.ts`.
After changing a schema: `UPDATE_WIDGET_SCHEMAS=1 npx vitest run tests/visuals/schema-files.test.ts`.

## 9. Results

Last full runs (production build, Chromium with software WebGL, this machine):

| Check | Result |
|---|---|
| Web unit tests (all of `apps/web`) | 20 files, 192 tests passed (the visuals part: 10 files, 120 tests) |
| API tests for widget schemas, block validation, plan and routes, run against these schema files | 189 passed |
| Visuals e2e, three viewports | 193 passed, 26 skipped (keyboard-only tests run on the laptop project; budget and perf are measured once, at 360 px) of 219 |
| Visuals real stack (`real/real-lesson.real.ts`, phone and laptop) | 6 passed |
| Existing suite specs touched by the lesson edit (`lesson`, `a11y`, `perf`) | passed |
| axe WCAG 2.1 A and AA | no violations on the gallery page, on each widget (steps shown, reason open), on the concept map in node detail, list and 3D view, the field viewer after a probe, the molecule viewer after an atom is picked |

Sizes (gzip of the real responses):

| Item | Compressed |
|---|---|
| core.concept-map (with d3-force) | 10.2 KB |
| maths.tangent-explorer | 2.9 KB |
| maths.chain-rule-viewer | 2.8 KB |
| physics.field-viewer | 4.2 KB |
| chem.molecule-viewer | 4.1 KB, plus three.js 182 KB (one shared chunk, loaded when a 3D picture is shown) |
| bio.step-animation | 4.0 KB |
| first screen: gallery shell / sign-in / lesson | 180.9 / 175.7 / 262.9 to 270.9 KB (the lesson number varies a few KB between runs; without the lazy block it measured 262.9, so the block adds about 2 KB). Budgets in `budget.spec.ts`: 190 / 185 / 285 |

Throttled 4G (1.6 Mbit/s, 150 ms, 4x CPU slowdown, 360 px): first contentful paint 504 to 536 ms; each widget usable 2.7 to
2.9 s after navigation; layout shift 0.009 to 0.044.

Audit findings that were fixed: map nodes were named differently from their drawn text (axe label-content-name-mismatch), so the
name is now the drawn text; nodes were 28 px tall on a phone, so the map never scales below 0.72 and is panned instead; list
buttons were narrower than 44 px; widgets that load above a widget moved it while a test dragged it, so loading blocks reserve
height and tests wait for a stable layout; a full 360 degree turn read as the opposite quaternion, so the exposed state uses the
sign with w at least 0.

Test-first log (each unit test file was written and run red before its code; the e2e spec of each widget was written and run
red before its widget was registered):

| Step | Red run | Green run |
|---|---|---|
| validator and schemas | `Cannot find package '@/visuals/validate'`, no tests ran; schema files: 6 failed, files missing | 26 passed |
| concept map graph | `Cannot find package '@/visuals/concept-map/graph'` | 7 passed |
| report, rotation, plan | `Cannot find package '@/visuals/report'` | 4 passed (later reshaped to the API plan) |
| concept map e2e | 6 failed (no gallery) | 6 passed, after fixing a duplicate h1 and the quaternion sign |
| tangent maths and e2e | `Cannot find package .../tangent-explorer/math`; widget block not found (timeout) | 17 passed; 8 passed |
| chain rule maths and e2e | `Cannot find package .../chain-rule-viewer/math`; block not found | 18 passed; 6 passed |
| field maths and e2e | `Cannot find package .../field-viewer/math`; block not found | 11 passed; 7 passed |
| molecule geometry and e2e | `Cannot find package .../molecule-viewer/math`; block not found | 22 passed; 8 passed |
| step animation logic and e2e | `Cannot find package .../step-animation/steps`; block not found | 13 passed; 7 passed (one e2e step count was my own mistake, fixed in the test) |

Note: the existing suite's config (`apps/web/playwright.config.ts`) matches every `*.spec.ts` under `tests/e2e`, so it also runs the visuals specs (they need no API). The real-stack tests are named `.real.ts` so that only their own config runs them.

## 10. Known limits and follow-ups

- The generated OpenAPI file and types of the web app (`openapi.json`, `lib/api/schema.d.ts`) are older than the API: the
  block's `interactive` field is read through a small local type until `npm run gen:api` is run against the current API.
- The concept map "overview" link goes to the concept's lesson (`/lesson?c=<id>`): the web app has no per-concept overview screen.
- The plan's `variant` does not change content (only `steps_on`, `pace`, `start` and `reason` are used). Hybridisation notes,
  explanations and step texts are written in code by people and need the same review as other content.
- `image_ref` of a fallback is not drawn (the steps and description are the fallback).
- Capacitor box optimisation and the capacitor charging widgets listed in 2.15 are not built (the build order in 2.15 lists the six above).
- A page scroll that starts on a map, field or 3D picture does not scroll the page (`touch-action: none`).
- React Strict Mode in development mounts a reporter twice; signals still arrive, only the hide-listener is detached in dev.
