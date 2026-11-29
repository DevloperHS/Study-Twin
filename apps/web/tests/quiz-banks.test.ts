import { describe, expect, it } from "vitest";
import { readerEntries } from "@/lib/topics";
import { QUIZ_BANKS, quizBank } from "@/src/data/quiz";
import { TIERS } from "@/src/data/quiz/types";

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
        }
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

      it("has flat 2D figures only", () => {
        for (const q of bank) {
          if (!q.figure) continue;
          expect(q.figure, q.id).toContain("<svg");
          expect(q.figure, q.id).not.toMatch(/3d|perspective|gradient|filter|<script|<image/i);
        }
      });
    });
  }
});

describe("reader topics", () => {
  it("every Physics reader topic slug has a non-empty quiz bank", () => {
    // Chemistry (solid-state) is outside this physics quiz task and shows the "not ready" screen.
    const entries = readerEntries().filter((e) => e.subject.id === "Physics");
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(quizBank(e.topic.id).length, e.topic.id).toBeGreaterThan(0);
    }
  });
});
