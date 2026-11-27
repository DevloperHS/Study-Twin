import { describe, expect, it } from "vitest";
import type { Run } from "@/src/lib/assess";
import { diagnosticSummary, nextTopicLink, testSummary } from "@/src/lib/summaries";

const base = {
  id: "r1",
  status: "finished",
  chapter_id: null,
  concepts: [],
  progress: { done: 3, total: 3 },
  next_question: null,
  question_frequency: "after_few_lines",
  notes: [],
  skipped_concepts: [],
  next_topic_open: true,
  walk: null,
} as const;

describe("run summaries", () => {
  it("a topic test summary is returned as it is", () => {
    const summary = { kind: "topic_test", text: "Test finished.", concepts: [], carried_forward: [], next_topic_open: true } as const;
    const run = { ...base, kind: "topic_test", summary } as unknown as Run;
    expect(testSummary(run)).toEqual(summary);
  });
  it("a finished run without a summary yet reads as empty, never as another kind", () => {
    const run = { ...base, kind: "topic_test", summary: null } as unknown as Run;
    expect(testSummary(run).concepts).toEqual([]);
    expect(testSummary(run).next_topic_open).toBe(true);
    const other = { kind: "diagnostic", text: "x", provisional: true, concepts: [], not_known: [] };
    const wrong = { ...base, kind: "diagnostic", summary: other } as unknown as Run;
    expect(testSummary(wrong).text).toBe("");
  });
  it("a diagnostic summary is provisional by default", () => {
    const run = { ...base, kind: "diagnostic", summary: null } as unknown as Run;
    expect(diagnosticSummary(run)).toMatchObject({ provisional: true, concepts: [], not_known: [] });
  });
});

describe("the next topic", () => {
  it("opens the lesson of the concept the API names", () => {
    const summary = { kind: "topic_test", text: "", concepts: [], carried_forward: [], next_topic_open: true, next_topic: { concept_id: "c-9", name: "Finding maxima" } } as const;
    expect(nextTopicLink(summary)).toEqual({ href: "/learn/concept/c-9", name: "Finding maxima" });
  });
  it("is null at the end of the line", () => {
    const summary = { kind: "topic_test", text: "", concepts: [], carried_forward: [], next_topic_open: true, next_topic: null } as const;
    expect(nextTopicLink(summary)).toBeNull();
    expect(nextTopicLink({ ...summary, next_topic: undefined })).toBeNull();
  });
});
