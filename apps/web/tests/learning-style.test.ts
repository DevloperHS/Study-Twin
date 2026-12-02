import { describe, expect, it } from "vitest";
import { describeChapter, fmtSeconds, INTRO, NEVER_RECORDED, QUIZ_USE, usualPace } from "@/src/behaviour/learning-style";
import type { S } from "@/src/lib/api";

const page = (n: number, seconds: number, extra: Partial<S["PageStats"]> = {}): S["PageStats"] => ({ page: n, seconds, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0, ...extra });
const q = (id: string, correct: boolean, ms: number): S["QuestionStats"] => ({ question_id: id, tier: "normal", attempts: 1, last_correct: correct, last_answer_ms: ms, last_review_ms: 1000 });
const profile = (o: Partial<S["BehaviourProfile"]> = {}): S["BehaviourProfile"] => ({
  chapter_id: "electrostatics",
  pages_total: 6,
  pages_seen: [],
  notes_seconds: 0,
  pages: [],
  quiz: { answered: 0, correct: 0, runs_finished: 0, median_answer_ms: null, median_review_ms: null, by_tier: [] },
  questions: [],
  evidence: { notes_events: 0, quiz_answers: 0, quiz_finishes: 0 },
  ...o,
});

describe("fmtSeconds", () => {
  it("reads naturally", () => {
    expect(fmtSeconds(0)).toBe("0 s");
    expect(fmtSeconds(45)).toBe("45 s");
    expect(fmtSeconds(60)).toBe("1 min");
    expect(fmtSeconds(80)).toBe("1 min 20 s");
    expect(fmtSeconds(600)).toBe("10 min");
    expect(fmtSeconds(3900)).toBe("1 h 5 min");
    expect(fmtSeconds(7200)).toBe("2 h");
  });
});

describe("describeChapter", () => {
  it("is null for a chapter with nothing recorded", () => {
    expect(describeChapter("Electrostatics", profile())).toBeNull();
  });

  it("says what was done in the notes, in numbers", () => {
    const p = profile({
      pages_seen: [1, 2, 3],
      notes_seconds: 80,
      pages: [page(1, 30, { taps: 2 }), page(2, 30, { rotations: 1, lens_opens: 1 }), page(3, 20, { slider_moves: 3 })],
      evidence: { notes_events: 8, quiz_answers: 0, quiz_finishes: 0 },
    });
    const d = describeChapter("Electrostatics", p)!;
    expect(d.title).toBe("Electrostatics");
    expect(d.notes).toEqual(["3 of 6 pages opened", "1 min 20 s on the notes", "2 taps", "1 turn of a figure", "3 slider moves", "explain opened 1 time"]);
    expect(d.quiz).toEqual([]);
  });

  it("says what was done in the quiz, in numbers", () => {
    const p = profile({
      quiz: { answered: 12, correct: 7, runs_finished: 1, median_answer_ms: 9400, median_review_ms: 3000, by_tier: [] },
      evidence: { notes_events: 0, quiz_answers: 12, quiz_finishes: 1 },
    });
    const d = describeChapter("Electrostatics", p)!;
    expect(d.notes).toEqual([]);
    expect(d.quiz).toEqual(["12 answers, 7 right", "about 9 s to answer", "finished 1 time"]);
  });

  it("uses singular forms", () => {
    const p = profile({
      pages_seen: [2],
      notes_seconds: 1,
      pages: [page(2, 1, { taps: 1, rotations: 1, slider_moves: 1, lens_opens: 1 })],
      quiz: { answered: 1, correct: 1, runs_finished: 0, median_answer_ms: 400, median_review_ms: 100, by_tier: [] },
      evidence: { notes_events: 1, quiz_answers: 1, quiz_finishes: 0 },
    });
    const d = describeChapter("Electrostatics", p)!;
    expect(d.notes).toContain("1 of 6 pages opened");
    expect(d.notes).toContain("1 tap");
    expect(d.notes).toContain("1 slider move");
    expect(d.quiz).toEqual(["1 answer, 1 right", "about 1 s to answer"]);
  });

  it("leaves out counts that are zero", () => {
    const p = profile({ pages_seen: [1], notes_seconds: 10, pages: [page(1, 10)], evidence: { notes_events: 1, quiz_answers: 0, quiz_finishes: 0 } });
    expect(describeChapter("Electrostatics", p)!.notes).toEqual(["1 of 6 pages opened", "10 s on the notes"]);
  });
});

describe("usualPace", () => {
  it("is empty without data", () => {
    expect(usualPace([])).toEqual({ pageSeconds: null, pages: 0, answerSeconds: null, answers: 0 });
  });
  it("is the median over every chapter, with how many it rests on", () => {
    const a = profile({ pages: [page(1, 20), page(2, 40)], questions: [q("a", true, 4000), q("b", false, 8000)] });
    const b = profile({ chapter_id: "magnetism", pages: [page(1, 60), page(2, 0)], questions: [q("c", true, 12000)] });
    expect(usualPace([a, b])).toEqual({ pageSeconds: 40, pages: 3, answerSeconds: 8, answers: 3 });
  });
});

describe("wording", () => {
  it("states what is recorded and never judges the student", () => {
    const p = profile({ pages_seen: [1, 2, 3], notes_seconds: 12, pages: [page(1, 4), page(2, 4), page(3, 4)], quiz: { answered: 9, correct: 1, runs_finished: 0, median_answer_ms: 700, median_review_ms: 100, by_tier: [] }, evidence: { notes_events: 3, quiz_answers: 9, quiz_finishes: 0 } });
    const d = describeChapter("Electrostatics", p)!;
    const text = [INTRO, NEVER_RECORDED, QUIZ_USE, ...d.notes, ...d.quiz].join(" ");
    expect(text).not.toMatch(/skimm|weak|careless|lazy|guess|distract|slow|poor|fail|bad|good|learner type|visual|auditory/i);
    expect(NEVER_RECORDED).toMatch(/type|select/i);
    expect(QUIZ_USE).toMatch(/never changes your score/i);
  });
});
