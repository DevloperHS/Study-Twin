import { describe, expect, it } from "vitest";
import { buildSelection, tokenize } from "@/lib/selection";

describe("tokenize", () => {
  it("splits words and keeps offsets that index the original body", () => {
    const body = "The derivative of x is simple.";
    const tokens = tokenize(body);
    const words = tokens.filter((t) => t.kind === "word");
    expect(words.map((w) => w.text)).toEqual(["The", "derivative", "of", "x", "is", "simple"]);
    for (const t of tokens) expect(body.slice(t.start, t.end)).toBe(t.text);
  });

  it("makes each $formula$ one token, numbered f0, f1 in order", () => {
    const body = "Use $f(x)=x^2$ then $f'(x)=2x$ here";
    const formulas = tokenize(body).filter((t) => t.kind === "formula");
    expect(formulas.map((f) => f.latex)).toEqual(["f(x)=x^2", "f'(x)=2x"]);
    expect(formulas.map((f) => f.termId)).toEqual(["f0", "f1"]);
  });

  it("covers the whole body with no gaps", () => {
    const body = "a $b$ c, d.\nNew line $e$";
    const tokens = tokenize(body);
    expect(tokens.map((t) => t.text).join("")).toBe(body);
  });

  it("leaves an unmatched dollar sign as plain text", () => {
    const body = "costs $5 today";
    expect(tokenize(body).some((t) => t.kind === "formula")).toBe(false);
  });

  it("handles unicode letters", () => {
    const words = tokenize("Δx approaches zero").filter((t) => t.kind === "word");
    expect(words[0].text).toBe("Δx");
  });
});

describe("buildSelection", () => {
  const body = "Line one is here.\nLine two has $x^2$ inside.";
  it("builds a word selection by offsets", () => {
    const tok = tokenize(body).find((t) => t.text === "one")!;
    expect(buildSelection(body, tok, "word")).toEqual({ start: tok.start, end: tok.end, kind: "word" });
  });
  it("builds a formula selection by term id", () => {
    const tok = tokenize(body).find((t) => t.kind === "formula")!;
    expect(buildSelection(body, tok, "formula")).toEqual({ term_id: "f0" });
  });
  it("builds a line selection covering only that line", () => {
    const tok = tokenize(body).find((t) => t.text === "two")!;
    const sel = buildSelection(body, tok, "line") as { start: number; end: number; kind: string };
    expect(body.slice(sel.start, sel.end)).toBe("Line two has $x^2$ inside.");
    expect(sel.kind).toBe("line");
  });
});
