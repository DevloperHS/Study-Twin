import { describe, expect, it } from "vitest";
import {
  bandLabel,
  buildAnswer,
  canSubmit,
  confidenceChoices,
  frequencyNote,
  inlineCheckpoints,
  initialNumeric,
  numericField,
  pickSessionId,
  resumeHref,
  runStartPath,
} from "@/lib/assess";

describe("canSubmit", () => {
  it("needs a confidence before anything can be submitted", () => {
    expect(canSubmit({ kind: "mcq", selected: ["a"], none: false, confidence: null })).toBe(false);
  });
  it("an MCQ needs exactly one option", () => {
    expect(canSubmit({ kind: "mcq", selected: [], none: false, confidence: "certain" })).toBe(false);
    expect(canSubmit({ kind: "mcq", selected: ["a", "b"], none: false, confidence: "certain" })).toBe(false);
    expect(canSubmit({ kind: "mcq", selected: ["a"], none: false, confidence: "certain" })).toBe(true);
  });
  it("an MSQ needs at least one option or an explicit none of these", () => {
    expect(canSubmit({ kind: "msq", selected: [], none: false, confidence: "guessing" })).toBe(false);
    expect(canSubmit({ kind: "msq", selected: [], none: true, confidence: "guessing" })).toBe(true);
    expect(canSubmit({ kind: "msq", selected: ["b", "c"], none: false, confidence: "fairly_sure" })).toBe(true);
  });
});

describe("buildAnswer", () => {
  it("sends the chosen ids, the confidence and the time taken", () => {
    expect(buildAnswer({ questionId: "q1", selected: ["a", "c"], none: false, confidence: "fairly_sure", responseMs: 4200 })).toEqual({
      question_id: "q1",
      selected: ["a", "c"],
      confidence: "fairly_sure",
      response_ms: 4200,
    });
  });
  it("none of these is an empty selection", () => {
    expect(buildAnswer({ questionId: "q1", selected: ["a"], none: true, confidence: "guessing" }).selected).toEqual([]);
  });
  it("adds the number with its unit only when one was typed", () => {
    const a = buildAnswer({ questionId: "q1", selected: ["a"], none: false, confidence: "certain", numeric: { value: " 9.8 ", unit: "m/s^2" } });
    expect(a.numeric).toEqual({ value: "9.8", unit: "m/s^2" });
    expect(buildAnswer({ questionId: "q1", selected: ["a"], none: false, confidence: "certain", numeric: { value: "  ", unit: "m" } }).numeric).toBeUndefined();
  });
});

describe("confidence choices", () => {
  it("lists guessing, fairly sure and certain in that order", () => {
    expect(confidenceChoices.map((c) => c.value)).toEqual(["guessing", "fairly_sure", "certain"]);
  });
});

describe("band wording", () => {
  it("uses only passed, almost and not yet", () => {
    expect(bandLabel("passed")).toBe("Passed");
    expect(bandLabel("almost")).toBe("Almost");
    expect(bandLabel("not_yet")).toBe("Not yet");
  });
});

describe("the numeric flag of a question", () => {
  it("a question without the flag asks for no number", () => {
    expect(numericField({ numeric: null })).toBeNull();
    expect(numericField({})).toBeNull();
  });
  it("a flagged question asks for a number and starts the unit with the one the key expects", () => {
    expect(numericField({ numeric: { unit: "m/s" } })).toEqual({ unit: "m/s" });
    expect(numericField({ numeric: { unit: null } })).toEqual({ unit: null });
  });
  it("the unit box is filled with the expected unit, and is empty (and not shown) when there is none", () => {
    expect(initialNumeric({ numeric: { unit: "m/s" } })).toEqual({ value: "", unit: "m/s" });
    expect(initialNumeric({ numeric: { unit: null } })).toEqual({ value: "", unit: "" });
  });
});

describe("inline question checkpoints (after which block a quick check appears)", () => {
  it("after a few lines: after every third block", () => {
    expect(inlineCheckpoints("after_few_lines", 7, false)).toEqual([3, 6]);
  });
  it("each topic: once, after the last block", () => {
    expect(inlineCheckpoints("after_each_topic", 5, false)).toEqual([5]);
  });
  it("a section: only at the end of the last topic of a chapter", () => {
    expect(inlineCheckpoints("after_section", 5, false)).toEqual([]);
    expect(inlineCheckpoints("after_section", 5, true)).toEqual([5]);
  });
  it("off: none, and an empty lesson has none", () => {
    expect(inlineCheckpoints("off", 9, true)).toEqual([]);
    expect(inlineCheckpoints("after_few_lines", 0, true)).toEqual([]);
  });
});

describe("frequencyNote", () => {
  it("says off turns back on after the session", () => {
    expect(frequencyNote("off")).toMatch(/turn back on after this session/);
    expect(frequencyNote("off")).toMatch(/topic test is still required/);
  });
  it("is empty when questions are on", () => expect(frequencyNote("after_each_topic")).toBe(""));
});

describe("pickSessionId (the study session that refreshers are counted against)", () => {
  it("prefers the running session, then the one stored on this device", () => {
    expect(pickSessionId("live", "old")).toBe("live");
    expect(pickSessionId(null, "old")).toBe("old");
    expect(pickSessionId(null, null)).toBeNull();
  });
});

describe("resumeHref", () => {
  const run = (kind: "diagnostic" | "topic_test" | "root_check", id = "r1") => ({ id, kind, chapter_id: null, progress: { done: 1, total: 3 } });
  it("points each kind of open run at its own screen", () => {
    expect(resumeHref(run("topic_test"))).toBe("/test?run=r1");
    expect(resumeHref(run("diagnostic"))).toBe("/diagnostic?run=r1");
    expect(resumeHref(run("root_check"))).toBe("/root-cause?run=r1");
  });
});

describe("runStartPath", () => {
  it("is the real assessment route per kind", () => {
    expect(runStartPath("topic_test")).toBe("/api/v1/assessment/tests");
    expect(runStartPath("diagnostic")).toBe("/api/v1/assessment/diagnostics");
    expect(runStartPath("root_check")).toBe("/api/v1/assessment/root-checks");
  });
});
