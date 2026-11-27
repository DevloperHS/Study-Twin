import { describe, expect, it } from "vitest";
import { codePointToUtf16, lineSpan, pieces, utf16ToCodePoint, wordSpan } from "@/src/lib/math";

describe("lesson text helpers", () => {
  it("converts UTF-16 offsets to code points (astral characters count once)", () => {
    const s = "a𝑥b c";
    expect(utf16ToCodePoint(s, 3)).toBe(2); // after "a𝑥"
    expect(codePointToUtf16(s, 2)).toBe(3);
  });

  it("splits text into words and inline formulas with code-point offsets", () => {
    const body = "Slope is $\\frac{dy}{dx}$ here. Next one.";
    const ps = pieces(body);
    const f = ps.find((p) => p.type === "formula")!;
    expect(f).toMatchObject({ tex: "\\frac{dy}{dx}", index: 0 });
    expect(Array.from(body).slice(f.start, f.end).join("")).toBe("$\\frac{dy}{dx}$");
    const here = ps.find((p) => p.type === "word" && p.text === "here.")! as Extract<(typeof ps)[number], { type: "word" }>;
    const w = wordSpan(here);
    expect(Array.from(body).slice(w.start, w.end).join("")).toBe("here");
    const l = lineSpan(ps, ps.indexOf(here));
    expect(Array.from(body).slice(l.start, l.end).join("")).toBe("Slope is $\\frac{dy}{dx}$ here.");
  });
});
