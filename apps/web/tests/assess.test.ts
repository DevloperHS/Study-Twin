import { describe, expect, it } from "vitest";
import type { S } from "@/src/lib/api";
import {
  bandLabel,
  buildAnswer,
  canSubmit,
  chapterScope,
  confidenceChoices,
  diagnosticSummary,
  frequencyNote,
  initialNumeric,
  isRunKind,
  nextTopicLink,
  rootSummary,
  runHref,
  startProblem,
  testSummary,
  toggleOption,
  type Run,
} from "@/src/lib/assess";

const base: Run = {
  id: "r1",
  kind: "topic_test",
  status: "finished",
  chapter_id: null,
  concepts: [],
  progress: { done: 3, total: 3 },
  next_question: null,
  question_frequency: "after_each_topic",
  notes: [],
  skipped_concepts: [],
  next_topic_open: true,
  summary: null,
  walk: null,
};

describe("what may be submitted", () => {
  it("needs a confidence first", () => {
    expect(canSubmit({ kind: "mcq", selected: ["a"], none: false, confidence: null })).toBe(false);
  });
  it("a single-answer question needs exactly one option", () => {
    expect(canSubmit({ kind: "mcq", selected: [], none: false, confidence: "certain" })).toBe(false);
    expect(canSubmit({ kind: "mcq", selected: ["a", "b"], none: false, confidence: "certain" })).toBe(false);
    expect(canSubmit({ kind: "mcq", selected: ["a"], none: false, confidence: "certain" })).toBe(true);
  });
  it("a multi-answer question needs an option or None of these", () => {
    expect(canSubmit({ kind: "msq", selected: [], none: false, confidence: "guessing" })).toBe(false);
    expect(canSubmit({ kind: "msq", selected: [], none: true, confidence: "guessing" })).toBe(true);
    expect(canSubmit({ kind: "msq", selected: ["b", "c"], none: false, confidence: "fairly_sure" })).toBe(true);
  });
  it("a question that asks for a number needs one typed", () => {
    const s = { kind: "mcq" as const, selected: ["a"], none: false, confidence: "certain" as const, numeric: { unit: "m/s" } };
    expect(canSubmit({ ...s, value: " " })).toBe(false);
    expect(canSubmit({ ...s, value: "9.8" })).toBe(true);
  });
  it("tapping keeps one choice for single-answer and toggles for multi-answer", () => {
    expect(toggleOption("mcq", ["a"], "b")).toEqual(["b"]);
    expect(toggleOption("msq", ["a"], "b")).toEqual(["a", "b"]);
    expect(toggleOption("msq", ["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("the answer body", () => {
  it("sends the chosen ids, confidence and time taken", () => {
    expect(buildAnswer({ questionId: "q1", selected: ["a", "c"], none: false, confidence: "fairly_sure", responseMs: 4200.4 })).toEqual({
      question_id: "q1",
      selected: ["a", "c"],
      confidence: "fairly_sure",
      response_ms: 4200,
    });
  });
  it("None of these is an empty selection", () => {
    expect(buildAnswer({ questionId: "q1", selected: ["a"], none: true, confidence: "guessing" }).selected).toEqual([]);
  });
  it("adds the number and unit only when typed", () => {
    expect(buildAnswer({ questionId: "q", selected: ["a"], none: false, confidence: "certain", numeric: { value: " 9.8 ", unit: " m/s^2 " } }).numeric).toEqual({ value: "9.8", unit: "m/s^2" });
    expect(buildAnswer({ questionId: "q", selected: ["a"], none: false, confidence: "certain", numeric: { value: "3", unit: "" } }).numeric).toEqual({ value: "3" });
    expect(buildAnswer({ questionId: "q", selected: ["a"], none: false, confidence: "certain", numeric: { value: " ", unit: "m" } }).numeric).toBeUndefined();
  });
  it("keeps the time inside what the API accepts", () => {
    expect(buildAnswer({ questionId: "q", selected: ["a"], none: false, confidence: "certain", responseMs: -5 }).response_ms).toBe(0);
    expect(buildAnswer({ questionId: "q", selected: ["a"], none: false, confidence: "certain", responseMs: 1e12 }).response_ms).toBe(86_400_000);
  });
});

describe("wording", () => {
  it("confidence: guessing, fairly sure, certain", () => {
    expect(confidenceChoices.map((c) => c.value)).toEqual(["guessing", "fairly_sure", "certain"]);
  });
  it("bands: passed, almost, not yet", () => {
    expect([bandLabel("passed"), bandLabel("almost"), bandLabel("not_yet")]).toEqual(["Passed", "Almost", "Not yet"]);
  });
  it("the unit box starts with the expected unit", () => {
    expect(initialNumeric({ numeric: { unit: "m/s" } })).toEqual({ value: "", unit: "m/s" });
    expect(initialNumeric({ numeric: null })).toEqual({ value: "", unit: "" });
  });
  it("says when quick questions are off, and that the topic test still counts", () => {
    expect(frequencyNote("off")).toMatch(/topic test is still needed/);
    expect(frequencyNote("after_each_topic")).toBe("");
  });
  it("names the normal start problems in plain words", () => {
    expect(startProblem("no_questions_available")).toMatch(/no questions/);
    expect(startProblem("not_failed_twice")).toMatch(/two wrong answers/);
    expect(startProblem("http_500")).toBeNull();
  });
});

describe("summaries", () => {
  it("a topic test summary is returned as it is", () => {
    const summary: S["TopicTestSummary"] = { kind: "topic_test", text: "Test finished.", concepts: [], carried_forward: [], next_topic_open: true };
    expect(testSummary({ ...base, summary })).toEqual(summary);
  });
  it("a missing or other summary reads as empty, never as another kind", () => {
    expect(testSummary(base)).toMatchObject({ text: "", concepts: [], next_topic_open: true });
    const other: S["DiagnosticSummary"] = { kind: "diagnostic", text: "x", provisional: true, concepts: [], not_known: [] };
    expect(testSummary({ ...base, summary: other }).text).toBe("");
    expect(diagnosticSummary({ ...base, kind: "diagnostic", summary: other })).toEqual(other);
    expect(diagnosticSummary(base)).toMatchObject({ provisional: true, concepts: [], not_known: [] });
    expect(rootSummary(base)).toMatchObject({ complete: false, root: null, chain: [] });
  });
  it("the next topic opens the lesson the API names, and is null at the end", () => {
    expect(nextTopicLink({ next_topic: { concept_id: "c9", name: "Maxima" } })).toEqual({ href: "/learn/concept/c9", name: "Maxima" });
    expect(nextTopicLink({ next_topic: null })).toBeNull();
    expect(nextTopicLink({})).toBeNull();
  });
});

describe("links and scope", () => {
  it("knows the three kinds of run", () => {
    expect(["diagnostic", "topic_test", "root_check"].every(isRunKind)).toBe(true);
    expect(isRunKind("quiz")).toBe(false);
    expect(runHref("root_check", "r1")).toBe("/learn/run/root_check/r1");
  });
  it("finds the chapter slug and subject the diagnostic needs from the learner map", () => {
    const overview = { subject: "maths", concepts: [{ id: "c2", name: "B", difficulty: 1 }] };
    const row = (id: string, chapter: string) =>
      ({ concept_id: id, chapter, subject: "maths" }) as S["ConceptStatus"];
    expect(chapterScope(overview, { concepts: [row("c1", "limits"), row("c2", "differentiation")] })).toEqual({ chapter_id: "differentiation", subject: "maths" });
    expect(chapterScope(overview, { concepts: [row("c1", "limits")] })).toBeNull();
  });
});
