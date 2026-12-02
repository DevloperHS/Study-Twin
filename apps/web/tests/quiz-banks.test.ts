import katex from "katex";
import { describe, expect, it } from "vitest";
import { readerEntries } from "@/lib/topics";
import { QUIZ_BANKS, quizBank } from "@/src/data/quiz";
import { withFiguresSpread } from "@/src/data/quiz/order";
import { TIERS, type Question } from "@/src/data/quiz/types";

/** Every piece of text a student sees in a question. */
const texts = (q: Question) => [q.stem, ...q.options, q.explanation];

describe("quiz banks", () => {
  for (const [slug, bank] of Object.entries(QUIZ_BANKS)) {
    describe(slug, () => {
      it("has unique ids and unique concept tags", () => {
        expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length);
        expect(new Set(bank.map((q) => q.concept)).size).toBe(bank.length);
      });

      it("has well formed questions", () => {
        for (const q of bank) {
          expect(q.options, q.id).toHaveLength(4);
          expect(new Set(q.options).size, `${q.id} options`).toBe(4);
          expect([0, 1, 2, 3], q.id).toContain(q.answer);
          expect(TIERS, q.id).toContain(q.tier);
          expect(q.stem.trim(), q.id).not.toBe("");
          expect(q.explanation.trim(), q.id).not.toBe("");
          expect(q.noteRef.trim(), q.id).not.toBe("");
          // No question claims to be a past paper question: that was never checked.
          expect(q.pyq, q.id).toBeUndefined();
        }
      });

      it("has every tier, in the order Normal, Harder, Very hard", () => {
        const order = bank.map((q) => TIERS.indexOf(q.tier));
        expect(order).toEqual([...order].sort((a, b) => a - b));
        for (const t of TIERS) expect(bank.some((q) => q.tier === t), t).toBe(true);
      });

      it("has a balanced answer key", () => {
        const counts = [0, 0, 0, 0];
        for (const q of bank) counts[q.answer]++;
        // No position holds more than about a third of the answers (guessing one letter cannot pay), and every position is used.
        for (const [i, c] of counts.entries()) {
          expect(c, `answer ${"ABCD"[i]} count ${counts}`).toBeLessThanOrEqual(Math.ceil(bank.length * 0.32));
          expect(c, `answer ${"ABCD"[i]} count ${counts}`).toBeGreaterThan(0);
        }
      });

      it("has a figure in every run of 4 questions (never more than 3 without one in a row)", () => {
        let run = 0;
        for (const [i, q] of bank.entries()) {
          run = q.figure ? 0 : run + 1;
          expect(run, `questions ${i - 2} to ${i + 1} (${q.id}) have no figure`).toBeLessThanOrEqual(3);
        }
      });

      it("has flat 2D figures only", () => {
        for (const q of bank) {
          if (!q.figure) continue;
          expect(q.figure, q.id).toContain("<svg");
          expect(q.figure, q.id).not.toMatch(/3d|perspective|gradient|filter|<script|<image/i);
        }
      });

      it("has figures that parse, carry a text label, and whose internal references all resolve", () => {
        for (const q of bank) {
          if (!q.figure) continue;
          const doc = new DOMParser().parseFromString(q.figure, "image/svg+xml");
          expect(doc.getElementsByTagName("parsererror"), `${q.id} is not well formed SVG`).toHaveLength(0);
          const svg = doc.documentElement;
          expect(svg.tagName, q.id).toBe("svg");
          expect(svg.getAttribute("role"), q.id).toBe("img");
          expect((svg.getAttribute("aria-label") ?? "").length, `${q.id} aria-label`).toBeGreaterThan(20);
          expect(svg.getAttribute("aria-label"), `${q.id} aria-label holds markup`).not.toMatch(/[<>]/);
          // Every url(#id) (markers) must point at an element inside the same figure.
          const ids = new Set(Array.from(doc.querySelectorAll("[id]")).map((e) => e.id));
          for (const m of q.figure.matchAll(/url\(#([^)]+)\)/g)) expect(ids.has(m[1]), `${q.id} uses missing #${m[1]}`).toBe(true);
        }
      });

      it("has formulas that KaTeX can render", () => {
        for (const q of bank) {
          for (const t of texts(q)) {
            const parts = t.split("$");
            expect(parts.length % 2, `${q.id}: unbalanced $ in "${t}"`).toBe(1);
            for (const [i, p] of parts.entries()) {
              if (i % 2 === 0) continue;
              expect(() => katex.renderToString(p, { throwOnError: true, strict: "error" }), `${q.id}: ${p}`).not.toThrow();
            }
          }
        }
      });

      it("writes units with a thin space and upright text", () => {
        for (const q of bank) for (const t of texts(q)) expect(t, q.id).not.toMatch(/\\text\{ /);
      });
    });
  }
});

describe("withFiguresSpread", () => {
  const q = (id: string, tier: Question["tier"], figure: boolean): Question => ({
    id,
    concept: id,
    tier,
    stem: "s",
    figure: figure ? "<svg/>" : undefined,
    options: ["a", "b", "c", "d"],
    answer: 0,
    explanation: "e",
    noteRef: "n",
    page: 1,
    conceptId: "c",
  });

  it("keeps every question once, groups the tiers, and spreads the figures", () => {
    const bank = [
      ...["a", "b", "c", "d", "e", "f"].map((id) => q(id, "normal", false)),
      q("F1", "normal", true),
      q("F2", "normal", true),
      q("h", "harder", false),
      q("F3", "harder", true),
    ];
    const out = withFiguresSpread(bank);
    expect(out.map((x) => x.id).sort()).toEqual(bank.map((x) => x.id).sort());
    expect(out.map((x) => x.tier)).toEqual([...Array(8).fill("normal"), "harder", "harder"]);
    expect(out.slice(0, 8).map((x) => (x.figure ? "F" : "."))).toEqual([".", ".", "F", ".", ".", ".", "F", "."]);
  });
});

describe("reader topics", () => {
  it("every reader topic slug, in every subject, has a non-empty quiz bank", () => {
    const entries = readerEntries();
    expect(entries.map((e) => e.subject.id)).toEqual(expect.arrayContaining(["Physics", "Chemistry"]));
    for (const e of entries) {
      expect(quizBank(e.topic.id).length, e.topic.id).toBeGreaterThan(0);
    }
  });
});
