import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { QUIZ_BANKS } from "@/src/data/quiz";
import { PAGE_CONCEPTS } from "@/src/data/quiz/concepts";

/** The notes book file behind each chapter. */
const BOOK: Record<string, string> = {
  electrostatics: "electrostatics",
  magnetism: "magnetism",
  "newtons-laws-of-motion": "newton-laws",
  "solid-state": "solid-state",
  "three-dimensional-geometry": "three-d-geometry",
};

const pagesIn = (book: string) =>
  [...readFileSync(join(__dirname, "..", "public", "notes", `${book}.html`), "utf8").matchAll(/<section class="page" id="p(\d+)"/g)].map((m) =>
    Number(m[1]),
  );

describe("quiz tags (page and concept of every question)", () => {
  it("covers every registered bank", () => {
    expect(Object.keys(BOOK).sort()).toEqual(Object.keys(QUIZ_BANKS).sort());
    expect(Object.keys(PAGE_CONCEPTS).sort()).toEqual(Object.keys(QUIZ_BANKS).sort());
  });

  for (const [slug, bank] of Object.entries(QUIZ_BANKS)) {
    describe(slug, () => {
      const pages = pagesIn(BOOK[slug]);

      it("names a concept for every page of the notes book, and for nothing else", () => {
        expect(Object.keys(PAGE_CONCEPTS[slug]).map(Number).sort((a, b) => a - b)).toEqual(pages);
      });

      it("tags every question with a real notes page and that page's concept", () => {
        for (const q of bank) {
          expect(Number.isInteger(q.page), `${q.id} page`).toBe(true);
          expect(pages, `${q.id} page ${q.page} is not in the notes book`).toContain(q.page);
          expect(q.conceptId, `${q.id} conceptId`).toBe(PAGE_CONCEPTS[slug][q.page]);
        }
      });
    });
  }
});
