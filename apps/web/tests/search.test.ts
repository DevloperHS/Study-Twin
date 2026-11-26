import { describe, expect, it } from "vitest";
import { cleanQuery, resultHref, TYPE_LABEL } from "@/lib/search";

const none = { concept_id: null, chapter_id: null, block_id: null, note_id: null, question_id: null };

describe("search helpers", () => {
  it("trims the query and asks for at least two characters", () => {
    expect(cleanQuery("  chain rule ")).toBe("chain rule");
    expect(cleanQuery(" a ")).toBeNull();
    expect(cleanQuery("   ")).toBeNull();
  });

  it("opens a concept or lesson result in the lesson reader", () => {
    expect(resultHref({ type: "concept", link: { ...none, concept_id: "c1", chapter_id: "h1" } })).toBe("/lesson?c=c1");
    expect(resultHref({ type: "explanation", link: { ...none, concept_id: "c1", block_id: "b1" } })).toBe("/lesson?c=c1");
  });

  it("opens a note in the notes screen and a mistake in its concept", () => {
    expect(resultHref({ type: "note", link: { ...none, note_id: "n1", concept_id: "c1" } })).toBe("/notes");
    expect(resultHref({ type: "mistake", link: { ...none, concept_id: "c9" } })).toBe("/lesson?c=c9");
  });

  it("falls back to the chapter, then to nothing", () => {
    expect(resultHref({ type: "concept", link: { ...none, chapter_id: "h1" } })).toBe("/chapter?id=h1");
    expect(resultHref({ type: "mistake", link: none })).toBeNull();
  });

  it("names every result type in plain words", () => {
    expect(TYPE_LABEL).toEqual({ note: "Your note", concept: "Topic", explanation: "Lesson text", mistake: "Your mistake" });
  });
});
