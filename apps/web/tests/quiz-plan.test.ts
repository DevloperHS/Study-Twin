import { describe, expect, it } from "vitest";
import { QUIZ_BANKS, quizBank } from "@/src/data/quiz";
import { MIN_QUESTIONS, MAX_UNSEEN, planQuiz } from "@/src/behaviour/quiz-plan";
import type { S } from "@/src/lib/api";

const ES = quizBank("electrostatics"); // 50 questions on pages 2 to 6

const flag = (on: boolean, items: (number | string)[] = [], facts: Record<string, number | null> = {}): S["Flag"] => ({ on, items, facts, basis: "floor" });
const flags = (o: Partial<S["Flags"]> = {}): S["FlagsOut"] => ({
  chapter_id: "electrostatics",
  baseline: { page_seconds_median: null, answer_ms_median: null, pages_observed: 0, answers_observed: 0 },
  flags: { unseen_pages: flag(false), skimmed: flag(false), lingered: flag(false), guess_prone: flag(false), fast_and_wrong: flag(false), ...o },
});
const profile = (seen: Record<number, number>, questions: S["QuestionStats"][] = []): S["BehaviourProfile"] => ({
  chapter_id: "electrostatics",
  pages_total: 6,
  pages_seen: Object.keys(seen).map(Number),
  notes_seconds: Object.values(seen).reduce((a, b) => a + b, 0),
  pages: Object.entries(seen).map(([page, seconds]) => ({ page: Number(page), seconds, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0 })),
  quiz: { answered: questions.length, correct: questions.filter((q) => q.last_correct).length, runs_finished: 0, median_answer_ms: null, median_review_ms: null, by_tier: [] },
  questions,
  evidence: { notes_events: Object.keys(seen).length, quiz_answers: questions.length, quiz_finishes: 0 },
});
const stat = (id: string, correct: boolean, ms = 8000): S["QuestionStats"] => ({ question_id: id, tier: "normal", attempts: 1, last_correct: correct, last_answer_ms: ms, last_review_ms: 1000 });

describe("planQuiz: fixed order when there is nothing to tailor from", () => {
  it("without a profile or flags the bank is served as it is", () => {
    for (const p of [planQuiz(ES, null, null), planQuiz(ES, profile({ 2: 30 }), null), planQuiz(ES, null, flags())]) {
      expect(p.tailored).toBe(false);
      expect(p.questions).toEqual(ES);
      expect(p.reasons).toEqual({});
    }
  });
  it("a student who opened no page gets the fixed order", () => {
    const p = planQuiz(ES, profile({}), flags({ unseen_pages: flag(true, [1, 2, 3, 4, 5, 6]) }));
    expect(p.tailored).toBe(false);
    expect(p.questions).toEqual(ES);
  });
  it("an empty bank stays empty", () => {
    expect(planQuiz([], profile({ 2: 30 }), flags()).questions).toEqual([]);
  });
});

describe("planQuiz: coverage", () => {
  const seen = { 2: 40, 3: 40, 5: 40 };
  const plan = planQuiz(ES, profile(seen), flags({ unseen_pages: flag(true, [4, 6]) }));

  it("is tailored and puts questions from opened pages first", () => {
    expect(plan.tailored).toBe(true);
    const covered = ES.filter((q) => q.page in seen).length;
    expect(plan.questions.slice(0, covered).every((q) => q.page in seen)).toBe(true);
  });
  it("adds at most 3 questions from pages not opened, last, each from a different page", () => {
    const rest = plan.questions.filter((q) => !(q.page in seen));
    expect(rest.length).toBeLessThanOrEqual(MAX_UNSEEN);
    expect(new Set(rest.map((q) => q.page)).size).toBe(rest.length);
    expect(plan.questions.slice(-rest.length)).toEqual(rest);
    for (const q of rest) expect(plan.reasons[q.id]).toMatch(/not opened/);
  });
  it("every question appears once and comes from the bank", () => {
    const ids = plan.questions.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of plan.questions) expect(ES).toContain(q);
  });
  it("keeps tiers in order inside the opened-pages part", () => {
    const covered = plan.questions.filter((q) => q.page in seen).map((q) => ["normal", "harder", "very-hard"].indexOf(q.tier));
    expect(covered).toEqual([...covered].sort((a, b) => a - b));
  });
  it("gives a reason, in numbers, to every question", () => {
    for (const q of plan.questions) expect(plan.reasons[q.id], q.id).toBeTruthy();
    const first = plan.questions[0];
    expect(plan.reasons[first.id]).toMatch(new RegExp(`page ${first.page}`));
  });
  it("tops up from pages not opened when the opened ones have too few questions", () => {
    const one = planQuiz(ES, profile({ 4: 20 }), flags());
    const own = ES.filter((q) => q.page === 4).length;
    expect(own).toBeLessThan(MIN_QUESTIONS);
    expect(one.questions.length).toBeGreaterThanOrEqual(MIN_QUESTIONS);
    expect(one.questions.slice(0, own).every((q) => q.page === 4)).toBe(true);
  });
  it("never serves more than the bank, and a small bank is served whole", () => {
    const small = ES.slice(0, 4);
    const p = planQuiz(small, profile({ [small[0].page]: 30 }), flags());
    expect(p.questions.length).toBeLessThanOrEqual(small.length);
    expect(new Set(p.questions.map((q) => q.id)).size).toBe(p.questions.length);
  });
});

describe("planQuiz: weight inside a tier", () => {
  const seen = { 2: 40, 3: 40, 4: 40, 5: 40, 6: 40 };
  const normal = ES.filter((q) => q.tier === "normal");
  const target = normal[normal.length - 1]; // last of its tier in the bank

  it("a question missed fast last time moves earlier, with the number in its reason", () => {
    const p = planQuiz(ES, profile(seen, [stat(target.id, false, 2000)]), flags({ fast_and_wrong: flag(true, [target.id]) }));
    const inTier = p.questions.filter((q) => q.tier === "normal");
    expect(inTier.findIndex((q) => q.id === target.id)).toBeLessThan(3);
    expect(p.reasons[target.id]).toMatch(/2 s/);
  });
  it("a question missed earlier moves up and one answered right moves down", () => {
    const wrong = normal[normal.length - 2];
    const right = normal[0];
    const p = planQuiz(ES, profile(seen, [stat(wrong.id, false), stat(right.id, true)]), flags());
    const order = p.questions.filter((q) => q.tier === "normal").map((q) => q.id);
    expect(order.indexOf(wrong.id)).toBeLessThan(order.indexOf(right.id));
    expect(order.indexOf(right.id)).toBeGreaterThan(order.length / 2);
    expect(p.reasons[wrong.id]).toMatch(/not right last time/i);
    expect(p.reasons[right.id]).toMatch(/right last time/i);
  });
  it("questions on a page lingered on come earlier", () => {
    const page = normal[normal.length - 1].page;
    const p = planQuiz(ES, profile({ ...seen, [page]: 200 }), flags({ lingered: flag(true, [page]) }));
    const order = p.questions.filter((q) => q.tier === "normal");
    const first = order.findIndex((q) => q.page === page);
    expect(first).toBeLessThanOrEqual(2);
    expect(p.reasons[order[first].id]).toMatch(/200 s/);
  });
});

describe("planQuiz: determinism and wording", () => {
  const prof = profile({ 2: 40, 3: 12, 5: 90 }, [stat(ES[0].id, false, 1500), stat(ES[1].id, true)]);
  const fl = flags({ fast_and_wrong: flag(true, [ES[0].id]), lingered: flag(true, [5]), unseen_pages: flag(true, [4, 6]) });

  it("the same input always gives the same plan", () => {
    expect(planQuiz(ES, prof, fl)).toEqual(planQuiz(ES, prof, fl));
  });
  it("does not change the bank it is given", () => {
    const copy = [...ES];
    planQuiz(ES, prof, fl);
    expect(ES).toEqual(copy);
  });
  it("no reason or summary calls the student a name", () => {
    const p = planQuiz(ES, prof, fl);
    const text = [p.summary, ...Object.values(p.reasons)].join(" ");
    expect(text).not.toMatch(/skimm|weak|careless|lazy|guess|distract|slow|poor|fail/i);
    for (const r of Object.values(p.reasons)) expect(r.length).toBeLessThanOrEqual(200);
  });
  it("works for every chapter bank", () => {
    for (const [slug, bank] of Object.entries(QUIZ_BANKS)) {
      const pages = [...new Set(bank.map((q) => q.page))].slice(0, 2);
      const p = planQuiz(bank, { ...profile(Object.fromEntries(pages.map((x) => [x, 30]))), chapter_id: slug }, flags());
      expect(p.tailored, slug).toBe(true);
      expect(new Set(p.questions.map((q) => q.id)).size, slug).toBe(p.questions.length);
    }
  });
});
