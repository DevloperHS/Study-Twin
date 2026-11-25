// Builds the book-style notes in apps/web/public/notes from the sources in this folder.
//   node notes-src/build.mjs
// Copied byte for byte from the template apps/web/public/notes/solid-state.html:
//   its <style>, its core script (renderer, Viz class with orbit camera and drag-to-rotate, chips, ro)
//   and its "book mode" script (3D page curl, sound, page slider, contents menu, #pageN).
// Each book = notes-src/<name>/model.js (pure formulas, also run by check.mjs) + figures.js + pages.html.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const template = read("apps/web/public/notes/solid-state.html");
const style = template.match(/<style>([\s\S]*?)<\/style>/)[1];
const bookStart = template.indexOf("/* ============ book mode");
const bookEnd = template.lastIndexOf("</script>");
if (bookStart < 0 || bookEnd < bookStart) throw new Error("book mode script not found in the template");
const book = template.slice(bookStart, bookEnd);
const coreStart = template.indexOf("/* ============ core ============ */");
const coreEnd = template.indexOf("/* ============ lattice generators");
if (coreStart < 0 || coreEnd < coreStart || !template.slice(coreStart, coreEnd).includes("function Viz(")) throw new Error("template core (Viz) not found");
const core = template.slice(coreStart, coreEnd);
const fonts = template.match(/<link rel="preconnect"[\s\S]*?display=swap" rel="stylesheet">/)[0];
const three = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
if (!template.includes(three)) throw new Error("template no longer loads three.js r128 from cdnjs");

const engine = read("notes-src/book/engine.js");
const extra = read("notes-src/book/extra.css");

const BOOKS = [
  { src: "electrostatics", out: "apps/web/public/notes/electrostatics.html", title: "Electrostatics — Class 12 Physics (Interactive 3D)" },
  { src: "magnetism", out: "apps/web/public/notes/magnetism.html", title: "Magnetism and Matter — Class 12 Physics, Chapter 5 (Interactive 3D)" },
  { src: "newton", out: "apps/web/public/notes/newton-laws.html", title: "Resultant of Two Forces — Class 11 Physics, Laws of Motion (Interactive 3D)" },
];

for (const b of BOOKS) {
  let pages = read(`notes-src/${b.src}/pages.html`);
  const model = read(`notes-src/${b.src}/model.js`);
  const figures = read(`notes-src/${b.src}/figures.js`);
  const n = (pages.match(/<section class="page"/g) || []).length;
  let i = 0;
  pages = pages.replace(/<div class="ft"><\/div>/g, () => `<div class="ft">Page ${++i} / ${n}</div>`);
  if (i !== n) throw new Error(`${b.src}: ${n} pages but ${i} footers`);
  const ids = [...pages.matchAll(/<section class="page" id="p(\d+)"/g)].map((m) => +m[1]);
  ids.forEach((id, k) => { if (id !== k + 1) throw new Error(`${b.src}: page ids must run p1..p${n}`); });

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${b.title}</title>
${fonts}
<link rel="stylesheet" href="lib/katex.css">
<style>${style}</style>
<style>
${extra}</style></head>
<body><div id="desk"><div id="stack">
${pages}
</div></div>
${three}
<script src="lib/katex.min.js"></script>
<script>
${core}
${engine}
${model}
${figures}
${book}</script></body></html>
`;
  writeFileSync(join(root, b.out), html);
  console.log(`${b.out}: ${n} pages, ${html.length} bytes`);
}
