import { describe, expect, it } from "vitest";
import { buildQuizRun } from "@/src/behaviour/quiz-run";
import { MAX_MS, QuizTimer } from "@/src/behaviour/quiz-timing";

function clock() {
  let t = 1000;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("QuizTimer", () => {
  it("measures answer time and explanation time per question", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-one", "normal");
    c.advance(8000);
    q.pick(true);
    c.advance(3000);
    q.next();
    q.show("q-two", "harder");
    c.advance(12000);
    q.pick(false);
    c.advance(1500);
    q.next();
    expect(q.snapshot()).toEqual({
      answers: [
        { question_id: "q-one", tier: "normal", correct: true, answer_ms: 8000, review_ms: 3000 },
        { question_id: "q-two", tier: "harder", correct: false, answer_ms: 12000, review_ms: 1500 },
      ],
      total_ms: 24500,
    });
  });

  it("does not count time while the tab is hidden", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-one", "normal");
    c.advance(2000);
    q.setVisible(false);
    c.advance(600000); // ten minutes in another app
    q.setVisible(true);
    c.advance(1000);
    q.pick(true);
    q.next();
    const s = q.snapshot();
    expect(s.answers[0].answer_ms).toBe(3000);
    expect(s.total_ms).toBe(3000);
  });

  it("keeps the first pick only (the screen locks the answer)", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-one", "normal");
    c.advance(1000);
    q.pick(false);
    c.advance(500);
    q.pick(true);
    q.next();
    expect(q.snapshot().answers).toEqual([{ question_id: "q-one", tier: "normal", correct: false, answer_ms: 1000, review_ms: 500 }]);
  });

  it("leaves out a question that was shown but never answered, and includes one whose explanation is still open", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-one", "normal");
    c.advance(4000);
    q.pick(true);
    c.advance(2000);
    expect(q.snapshot().answers).toEqual([{ question_id: "q-one", tier: "normal", correct: true, answer_ms: 4000, review_ms: 2000 }]);
    q.next();
    q.show("q-two", "normal");
    c.advance(9000);
    expect(q.snapshot().answers.map((a) => a.question_id)).toEqual(["q-one"]);
  });

  it("caps one answer at 30 minutes", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-one", "normal");
    c.advance(3 * 60 * 60 * 1000);
    q.pick(true);
    q.next();
    expect(q.snapshot().answers[0].answer_ms).toBe(MAX_MS);
  });
});

describe("buildQuizRun", () => {
  it("is null when nothing was answered", () => {
    const q = new QuizTimer(clock().now);
    q.show("q-one", "normal");
    expect(buildQuizRun(q, "electrostatics", 2, false)).toBeNull();
  });

  it("marks a run finished only when every question was answered", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-one", "normal");
    q.pick(true);
    q.next();
    expect(buildQuizRun(q, "electrostatics", 2, true, "key-12345678")?.finished).toBe(false);
    q.show("q-two", "normal");
    q.pick(true);
    q.next();
    const body = buildQuizRun(q, "electrostatics", 2, true, "key-12345678");
    expect(body).toMatchObject({ idempotency_key: "key-12345678", chapter_id: "electrostatics", served: 2, finished: true });
    expect(Object.keys(body!.answers[0]).sort()).toEqual(["answer_ms", "correct", "question_id", "review_ms", "tier"]); // no text, no option index
  });

  it("sends a question's text only for an answer that was wrong or very slow, never for a quick right one", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    const answer = (id: string, ok: boolean, ms: number) => { q.show(id, "normal"); c.advance(ms); q.pick(ok); q.next(); };
    answer("q-right", true, 5000);
    answer("q-wrong", false, 5000);
    answer("q-slow-right", true, 130_000);
    const stems = { "q-right": "Right stem", "q-wrong": "Wrong stem", "q-slow-right": "Slow stem", "q-unused": "x" };
    const by = Object.fromEntries(buildQuizRun(q, "electrostatics", 3, true, "key-12345678", stems)!.answers.map((a) => [a.question_id, a]));
    expect(by["q-right"]).not.toHaveProperty("stem");
    expect(by["q-wrong"]).toMatchObject({ stem: "Wrong stem" });
    expect(by["q-slow-right"]).toMatchObject({ stem: "Slow stem" });
  });

  it("cuts a very long question text to what the server accepts", () => {
    const c = clock();
    const q = new QuizTimer(c.now);
    q.show("q-long", "normal");
    q.pick(false);
    q.next();
    const body = buildQuizRun(q, "electrostatics", 1, true, "key-12345678", { "q-long": "x".repeat(5000) });
    expect(body!.answers[0].stem).toHaveLength(2000);
  });
});
