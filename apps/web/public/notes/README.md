# Notes shown inside the app

Every book here is a self-contained page that the Reader (`/reader/<topic>`) and the study screen (`/study/<topic>`)
show in an iframe. Pages may be framed by this site only (`next.config.ts`).

**All five books are generated. Do not edit them by hand:**

```bash
node notes-src/build.mjs   # rebuild every book
node notes-src/check.mjs   # numeric cross-check of every formula and figure direction
```

| Book | Source |
|---|---|
| `electrostatics.html`, `magnetism.html`, `newton-laws.html`, `three-d-geometry.html` (Maths, Chapter 11) | `notes-src/<book>/` (`model.js`, `figures.js`, `pages.html`) on top of the template |
| `solid-state.html` | the owner's original, kept unchanged in `notes-src/template/solid-state.html` (also the template for the others) |

Every book gets the same reading experience from `notes-src/book/`:

- `extra.css`: printed-book look (warm paper, serif headings, no boxes or side bars), full-screen page, ⋮ menu styles.
- `curl.js`: FlippingBook-style corner page curl that follows the finger, and the ⋮ menu (pages, contents, sound,
  3D / Front / Top / Side for the figures on the page).
- `engine.js` (Physics and Maths books): KaTeX, sliders, figures with orthographic flat views and correct angle marks.
- `lens.js` + `rules.mjs`: **Lens**. Phone: hold a word for about half a second, slide over the text, lift the finger.
  Mouse: right-click a word or a selection, select text and let go, or double-click a word. A shutter slides up and
  explains the selection; a tap outside closes it. The Lens opens straight into Gemini's explanation; follow-up doubts go in the box
  at the bottom; a sent question can be edited, and an answer can be stopped. Answers come through the app's server
  route `/api/lens` (`src/lib/lens-server.ts`), which sends Gemini a **concept pack** from this chapter only: the
  matching paragraphs (section titles and two-word phrases weigh most), the section's key formulas with their
  numbers, and the book's own common-doubt notes, each with its page. Gemini frames the answer the way JEE/NEET test
  the idea and ends with a short "Try this" question solvable from the chapter. There is no past-year-question data
  in the repo yet; these are exam-style questions written from the chapter, never labelled as past-year papers. Answers come only from that chapter's
  **rule data**, built from its own pages at build time and embedded as `<script id="rules">`: the term's
  definition sentence in the book, a formula with its number and the sentence that introduces it, the book's own
  notes on common doubts (Check., Direction., Remember. …), and where it is in the chapter ("Read it on page N").
  The key term names of each chapter are listed in `notes-src/<book>/terms.txt` (names only; the text comes from
  the book). No AI and nothing sent anywhere, so nothing can be made up.
- Sound: `page-turn.mp3` (first 0.8 s) when present, else the template's paper sound. Off until the student turns it on.

Libraries: KaTeX from `lib/` (npm `katex@0.16.11`, fonts inlined); three.js r128 from cdnjs, as in the template
(the e2e tests serve the identical copy in `e2e/fixtures/three.min.js`).

To add a book: build it here, then add a topic with `notes: { status: "reader", buttonLabel, src: "/notes/..." }`
to `src/data/<subject>-topics.ts`. It then shows on Home for that subject.
