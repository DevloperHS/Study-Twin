# Notes shown inside the app

Every book here is a self-contained page that the Reader (`/reader/<topic>`) and the study screen (`/study/<topic>`)
show in an iframe. Pages may be framed by this site only (`next.config.ts`).

**All four books are generated. Do not edit them by hand:**

```bash
node notes-src/build.mjs   # rebuild every book
node notes-src/check.mjs   # numeric cross-check of every formula and figure direction
```

| Book | Source |
|---|---|
| `electrostatics.html`, `magnetism.html`, `newton-laws.html` | `notes-src/<book>/` (`model.js`, `figures.js`, `pages.html`) on top of the template |
| `solid-state.html` | the owner's original, kept unchanged in `notes-src/template/solid-state.html` (also the template for the others) |

Every book gets the same reading experience from `notes-src/book/`:

- `extra.css`: printed-book look (warm paper, serif headings, no boxes or side bars), full-screen page, ⋮ menu styles.
- `curl.js`: FlippingBook-style corner page curl that follows the finger, and the ⋮ menu (pages, contents, sound,
  3D / Front / Top / Side for the figures on the page).
- `engine.js` (Physics books): KaTeX, sliders, figures with orthographic flat views and correct angle marks.
- Sound: `page-turn.mp3` (first 0.8 s) when present, else the template's paper sound. Off until the student turns it on.

Libraries: KaTeX from `lib/` (npm `katex@0.16.11`, fonts inlined); three.js r128 from cdnjs, as in the template
(the e2e tests serve the identical copy in `e2e/fixtures/three.min.js`).

To add a book: build it here, then add a topic with `notes: { status: "reader", buttonLabel, src: "/notes/..." }`
to `src/data/<subject>-topics.ts`. It then shows on Home for that subject.
