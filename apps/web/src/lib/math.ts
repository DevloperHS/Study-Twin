/**
 * Lesson text helpers. Blocks are plain text with inline formulas in $...$ (formula blocks are pure LaTeX).
 * All offsets the API uses are Python string indexes = Unicode code points, not UTF-16 units.
 */
import katex from "katex";

export function tex(src: string, display = false): string {
  return katex.renderToString(src, { throwOnError: false, strict: false, displayMode: display, output: "htmlAndMathml" });
}

/** UTF-16 index (what the DOM gives) → code point index (what the API wants). */
export function utf16ToCodePoint(s: string, i: number): number {
  return Array.from(s.slice(0, i)).length;
}
/** Code point index → UTF-16 index. */
export function codePointToUtf16(s: string, cp: number): number {
  return Array.from(s).slice(0, cp).join("").length;
}

export type Piece =
  | { type: "word"; text: string; start: number; end: number; line: number }
  | { type: "space"; text: string }
  | { type: "formula"; tex: string; start: number; end: number; index: number; line: number };

/**
 * Split a text block into tappable words and inline formulas, with code-point offsets.
 * `line` counts sentences (a "line" selection is the sentence the word is in).
 */
export function pieces(body: string): Piece[] {
  const cps = Array.from(body);
  const out: Piece[] = [];
  let i = 0, line = 0, formula = 0;
  while (i < cps.length) {
    const c = cps[i];
    if (c === "$") {
      let j = i + 1;
      while (j < cps.length && cps[j] !== "$") j++;
      out.push({ type: "formula", tex: cps.slice(i + 1, j).join(""), start: i, end: Math.min(j + 1, cps.length), index: formula++, line });
      i = j + 1;
    } else if (/\s/.test(c)) {
      let j = i;
      while (j < cps.length && /\s/.test(cps[j])) j++;
      out.push({ type: "space", text: cps.slice(i, j).join("") });
      if (cps.slice(i, j).includes("\n")) line++;
      i = j;
    } else {
      let j = i;
      while (j < cps.length && !/\s/.test(cps[j]) && cps[j] !== "$") j++;
      const text = cps.slice(i, j).join("");
      out.push({ type: "word", text, start: i, end: j, line });
      if (/[.!?]["')\]]*$/.test(text)) line++;
      i = j;
    }
  }
  return out;
}

/** The word itself without surrounding punctuation, as code-point offsets (a "word" selection has no spaces). */
export function wordSpan(p: Extract<Piece, { type: "word" }>): { start: number; end: number } {
  const cps = Array.from(p.text);
  let a = 0, b = cps.length;
  while (a < b && /[^\p{L}\p{N}]/u.test(cps[a])) a++;
  while (b > a && /[^\p{L}\p{N}]/u.test(cps[b - 1])) b--;
  if (a === b) return { start: p.start, end: p.end };
  return { start: p.start + a, end: p.start + b };
}

/** The sentence ("line") containing piece index k, as code-point offsets, capped at 600 characters. */
export function lineSpan(ps: Piece[], k: number): { start: number; end: number } {
  const line = (ps[k] as { line: number }).line;
  let start = Infinity, end = -1;
  for (const p of ps) if (p.type !== "space" && p.line === line) { start = Math.min(start, p.start); end = Math.max(end, p.end); }
  return { start, end: Math.min(end, start + 600) };
}
