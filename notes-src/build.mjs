// Builds the book-style notes in apps/web/public/notes from the sources in this folder.
//   node notes-src/build.mjs
// Copied byte for byte from the template notes-src/template/solid-state.html:
//   its <style>, its core script (renderer, Viz class with orbit camera and drag-to-rotate, chips, ro)
//   and its "book mode" script (3D page curl, sound, page slider, contents menu, #pageN).
// Each book = notes-src/<name>/model.js (pure formulas, also run by check.mjs) + figures.js + pages.html.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRules } from "./book/rules.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");

// The owner's original book (unchanged). It is the template for every book and is itself rebuilt into
// apps/web/public/notes/solid-state.html with the same reading look, ⋮ menu, corner curl and sound.
// The books are study material, not app instructions: the template's "How to use" box is left out.
// The Solid State's captions are rewritten as statements (each must match exactly once).
const STUDY_TEXT = [
  ["<b>Move the sliders</b> or press a crystal-system chip; the box tells you which of the seven systems it is.", "The box below names which of the seven crystal systems it is."],
  [" In <i>A + B</i> press <i>T voids</i> / <i>O voids</i> to see the holes between two layers.", " <i>A + B</i> shows the holes between two layers: tetrahedral (T) and octahedral (O) voids."],
  [" Press a chip to see one void, or all of them.", ""],
  [" Choose the unknown, type the other numbers, or press an NCERT example.", ""],
  ["Drag the slider: at higher temperature", "At higher temperature"],
  ["Press <i>Apply electric field</i>: free electrons", "In an electric field, free electrons"],
  [" Press a chip to find the voids.", ""],
];
const template = STUDY_TEXT.reduce((t, [a, b]) => {
  if (t.split(a).length !== 2) throw new Error("template study text not found once: " + a);
  return t.replace(a, () => b);
}, read("notes-src/template/solid-state.html").replace(/<div class="how">[\s\S]*?<\/div>\n?/g, ""));
const style = template.match(/<style>([\s\S]*?)<\/style>/)[1];
const bookStart = template.indexOf("/* ============ book mode");
const bookEnd = template.lastIndexOf("</script>");
if (bookStart < 0 || bookEnd < bookStart) throw new Error("book mode script not found in the template");
const OLD_SOUND = "function sound(){if(!snd)return;var a=actx();if(!a)return;try{paper(a,a.currentTime)}catch(e){}}";
if (!template.includes(OLD_SOUND)) throw new Error("template page-turn sound() not found");
// Page-turn sound: notes/page-turn.mp3 when it is there (first 0.8 s, faded out), else the template's own paper sound.
const NEW_SOUND = "var TURN=null;function loadTurn(a){if(TURN!==null)return;TURN=false;fetch('page-turn.mp3').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}).then(function(b){return a.decodeAudioData(b)}).then(function(buf){TURN=buf}).catch(function(){TURN=false})}" +
  "function sound(){if(!snd)return;var a=actx();if(!a)return;loadTurn(a);try{if(TURN){var s=a.createBufferSource(),g=a.createGain(),t=a.currentTime,d=Math.min(.8,TURN.duration);s.buffer=TURN;g.gain.setValueAtTime(.9,t);g.gain.setValueAtTime(.9,t+d*.6);g.gain.linearRampToValueAtTime(0,t+d);s.connect(g);g.connect(a.destination);s.start(t);s.stop(t+d+.02)}else paper(a,a.currentTime)}catch(e){}}" +
  "addEventListener('pointerdown',function once(){var a=actx();if(a)loadTurn(a);removeEventListener('pointerdown',once)});";
// Page turn: the template's rotateY turn (clear/begin/render/finish) is replaced by a corner curl (notes-src/book/curl.js).
const turnStart = template.indexOf(" function clear(pg)"), turnEnd = template.indexOf(" function run(target");
if (turnStart < 0 || turnEnd < turnStart) throw new Error("template page-turn functions not found");
const OLD_TURN = template.slice(turnStart, turnEnd);
const CURL = read("notes-src/book/curl.js") + read("notes-src/book/lens.js") + read("notes-src/book/contents.js");
const hasTurn = existsSync(join(root, "apps/web/public/notes/page-turn.mp3"));
// Sound is off until the student turns it on; the button shows a line speaker icon instead of an emoji.
const OLD_SND = "cur=0,snd=true", OLD_ICON = "$('bm').textContent=snd?'🔊':'🔇'";
if (!template.includes(OLD_SND) || !template.includes(OLD_ICON)) throw new Error("template sound state or icon not found");
const SPK = "<svg width=\\'22\\' height=\\'22\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\' stroke=\\'currentColor\\' stroke-width=\\'1.7\\' stroke-linecap=\\'round\\' stroke-linejoin=\\'round\\' aria-hidden=\\'true\\'><path d=\\'M4 9.5h3.5L12 5.5v13l-4.5-4H4z\\'/>";
const NEW_ICON = "$('bm').innerHTML=snd?'" + SPK + "<path d=\\'M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11\\'/></svg>':'" + SPK + "<path d=\\'M16 9.5l5 5M21 9.5l-5 5\\'/></svg>';$('bm').setAttribute('aria-pressed',snd);$('bm').setAttribute('aria-label',snd?'Sound on':'Sound off')";
const bookBase = template.slice(bookStart, bookEnd).replace(OLD_TURN, () => CURL).replace(OLD_SND, () => "cur=0,snd=false").replace(OLD_ICON, () => NEW_ICON);
const book = hasTurn ? bookBase.replace(OLD_SOUND, () => NEW_SOUND) : bookBase;
console.log(hasTurn ? "page turn sound: notes/page-turn.mp3" : "page turn sound: template paper sound (no apps/web/public/notes/page-turn.mp3)");
const coreStart = template.indexOf("/* ============ core ============ */");
const coreEnd = template.indexOf("/* ============ lattice generators");
if (coreStart < 0 || coreEnd < coreStart || !template.slice(coreStart, coreEnd).includes("function Viz(")) throw new Error("template core (Viz) not found");
const core = template.slice(coreStart, coreEnd);
const fonts = template.match(/<link rel="preconnect"[\s\S]*?display=swap" rel="stylesheet">/)[0];
const three = '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>';
if (!template.includes(three)) throw new Error("template no longer loads three.js r128 from cdnjs");

const engine = read("notes-src/book/engine.js");
// Rule data for the Lens, as an inert JSON block (no "</" inside, so it cannot end the script tag).
const rulesTag = (r) => `<script type="application/json" id="rules">${JSON.stringify(r).replace(/</g, "\\u003c")}</script>`;
const extra = read("notes-src/book/extra.css");

const BOOKS = [
  { src: "electrostatics", out: "apps/web/public/notes/electrostatics.html", title: "Electrostatics — Class 12 Physics (Interactive 3D)" },
  { src: "magnetism", out: "apps/web/public/notes/magnetism.html", title: "Magnetism and Matter — Class 12 Physics, Chapter 5 (Interactive 3D)" },
  { src: "newton", out: "apps/web/public/notes/newton-laws.html", title: "Resultant of Two Forces — Class 11 Physics, Laws of Motion (Interactive 3D)" },
  { src: "three-d", out: "apps/web/public/notes/three-d-geometry.html", title: "Three Dimensional Geometry — Class 12 Maths, Chapter 11 (Interactive 3D)" },
];

for (const b of BOOKS) {
  const built = buildRules(read(`notes-src/${b.src}/pages.html`), read(`notes-src/${b.src}/terms.txt`));
  let pages = built.html;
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
${rulesTag(built.rules)}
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
  console.log(`${b.out}: ${n} pages, ${html.length} bytes, rules: ${built.rules.terms.length} terms, ${built.rules.formulas.length} formulas, ${built.rules.doubts.length} doubts`);
}

// The Solid State: the original page, with the shared book look (extra.css) and the shared book script changes.
{
  const tStyle = template.indexOf("</style>"), tBook = template.indexOf("/* ============ book mode");
  const sStart = template.indexOf('<div id="stack">'), sEnd = template.indexOf("<script", sStart);
  if (sStart < 0 || sEnd < 0) throw new Error("template #stack not found");
  const ss = buildRules(template.slice(sStart, sEnd), read("notes-src/template/terms.txt"));
  const body = ss.html + rulesTag(ss.rules) + "\n";
  const html = template.slice(0, tStyle + 8) + "\n<style>\n" + extra + "</style>" + template.slice(tStyle + 8, sStart) + body + template.slice(sEnd, tBook) + book + template.slice(bookEnd);
  writeFileSync(join(root, "apps/web/public/notes/solid-state.html"), html);
  console.log(`apps/web/public/notes/solid-state.html: ${html.length} bytes, rules: ${ss.rules.terms.length} terms, ${ss.rules.formulas.length} formulas, ${ss.rules.doubts.length} doubts`);
}
