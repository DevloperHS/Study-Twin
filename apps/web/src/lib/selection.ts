// Splits a lesson block body into tappable tokens. Offsets index the original body string
// (UTF-16 code units in JS; lesson text is BMP text, so they match the API's code point offsets).

export type TokenKind = "word" | "formula" | "space" | "punct";

export type Token = {
  kind: TokenKind;
  text: string;
  start: number;
  end: number;
  /** formula tokens only */
  latex?: string;
  termId?: string;
};

export type Selection =
  | { start: number; end: number; kind: "word" | "line" | "concept" }
  | { term_id: string };

const PIECE = /\$([^$\n]+)\$|([\p{L}\p{N}]+(?:['’][\p{L}]+)*)|(\s+)|([^\s\p{L}\p{N}])/gu;

export function tokenize(body: string): Token[] {
  const tokens: Token[] = [];
  let formulaIndex = 0;
  for (const m of body.matchAll(PIECE)) {
    const start = m.index ?? 0;
    const text = m[0];
    const end = start + text.length;
    if (m[1] !== undefined) {
      tokens.push({ kind: "formula", text, start, end, latex: m[1], termId: `f${formulaIndex++}` });
    } else if (m[2] !== undefined) tokens.push({ kind: "word", text, start, end });
    else if (m[3] !== undefined) tokens.push({ kind: "space", text, start, end });
    else tokens.push({ kind: "punct", text, start, end });
  }
  return tokens;
}

export type SelectionKind = "word" | "formula" | "line";

export function buildSelection(body: string, token: Token, kind: SelectionKind): Selection {
  if (kind === "formula") {
    if (!token.termId) throw new Error("not a formula token");
    return { term_id: token.termId };
  }
  if (kind === "word") return { start: token.start, end: token.end, kind: "word" };
  const start = body.lastIndexOf("\n", token.start - 1) + 1;
  const nl = body.indexOf("\n", token.start);
  return { start, end: nl === -1 ? body.length : nl, kind: "line" };
}
