# Notes shown inside the app

Every file here is a self-contained notes page that the Reader (`/reader/<topic>`) shows in an iframe.
Pages may be framed by this site only (`next.config.ts`).

| Path | Source | Changes | Libraries |
|---|---|---|---|
| `magnetism/` | Claude artifact `XjbJqpKKGgSUZyvQiFk75W` (Magnetism and Matter, NCERT Class 12 Ch. 5) | one added `<link>` to `../in-app.css` before `</head>` (white pages) | local `three.min.js` = three r128 (npm `three@0.128.0` `build/three.min.js`, byte-identical); `katex.min.js` = KaTeX 0.16.11 (npm `katex@0.16.11` `dist/katex.min.js`, byte-identical); `katex.css` = KaTeX CSS with fonts inlined |
| `newtons-laws/` | Claude artifact `XwQmJNvR9zd3zc79toqaAg` (Resultant of Two Forces) | same one `<link>` | same three files as `magnetism/` (identical hashes) |
| `solid-state.html` | supplied by the owner (The Solid State, NCERT Class 12 Chemistry Unit 1, 13 pages, Play-Books-style page curl that follows the finger, page-turn sound, page slider, contents menu; `#pageN` opens page N, page 6 = Voids) | **none** (do not edit) | three.js r128 from **cdnjs** — needs internet; without it the pages do not appear |

All three load Inter and Source Serif 4 from Google Fonts. The Solid State page-turn sound starts only after the first
tap (browser autoplay rule); the iframe has `allow="autoplay"`.

To add notes: put the page here, then add a topic with `notes: { status: "reader", buttonLabel, src: "/notes/..." }`
to `src/data/<subject>-topics.ts`.

## Book-style notes built from `notes-src/`

`electrostatics.html`, `magnetism.html` and `newton-laws.html` are generated — do not edit them by hand:

```bash
node notes-src/build.mjs   # rebuild the three books
node notes-src/check.mjs   # numeric cross-check of every formula and figure direction
```

Each book copies the template's `<style>`, core script (renderer, `Viz` class, chips) and book-mode script
byte for byte from `solid-state.html`, then adds `notes-src/book/engine.js` (KaTeX, sliders, 3D / Front / Top / Side
view buttons with orthographic flat views and double-tap) and the book's `model.js`, `figures.js` and `pages.html`.
KaTeX comes from `lib/` (npm `katex@0.16.11`, fonts inlined); three.js r128 from cdnjs, as in the template.
The originals are kept unchanged in `notes-src/*-old.html` and the older copies in `magnetism/` and `newtons-laws/`.
