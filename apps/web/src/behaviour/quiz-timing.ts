// How long a student takes on each chapter-quiz question, measured on the phone. Only time the tab is visible counts, so
// a student who switches apps is not recorded as slow. These are SIGNALS (counts of milliseconds), never a verdict about
// the student and never a score. Confidence is not asked in the screen: it is worked out later, from these numbers
// against the student's own usual pace.
export const MAX_MS = 30 * 60 * 1000;
export const MAX_RUN_MS = 4 * 60 * 60 * 1000;

export type QuizAnswerSignal = { question_id: string; tier: string; correct: boolean; answer_ms: number; review_ms: number };

type Phase = "idle" | "answer" | "review";

const clamp = (ms: number, max: number) => Math.max(0, Math.min(max, Math.round(ms)));

export class QuizTimer {
  private phase: Phase = "idle";
  private last: number;
  private visible: boolean;
  private total = 0;
  private answerMs = 0;
  private reviewMs = 0;
  private current: { id: string; tier: string; correct?: boolean; answerMs?: number } | null = null;
  private done: QuizAnswerSignal[] = [];

  constructor(
    private now: () => number = () => performance.now(),
    visible = true,
  ) {
    this.last = now();
    this.visible = visible;
  }

  /** Adds the time since the last call to the running phase, only while the tab is visible. */
  private tick(): void {
    const t = this.now();
    if (this.visible) {
      const d = Math.max(0, t - this.last);
      this.total += d;
      if (this.phase === "answer") this.answerMs += d;
      else if (this.phase === "review") this.reviewMs += d;
    }
    this.last = t;
  }

  setVisible(v: boolean): void {
    this.tick();
    this.visible = v;
  }

  /** A question is on screen. Closes the previous one if its Next was never pressed. */
  show(id: string, tier: string): void {
    this.tick();
    this.closeCurrent();
    this.current = { id, tier };
    this.phase = "answer";
    this.answerMs = 0;
    this.reviewMs = 0;
  }

  /** The student picked an option (the screen locks the answer after the first pick). */
  pick(correct: boolean): void {
    this.tick();
    if (!this.current || this.current.correct !== undefined) return;
    this.current.correct = correct;
    this.current.answerMs = this.answerMs;
    this.phase = "review";
    this.reviewMs = 0;
  }

  /** The student moved on from the explanation. */
  next(): void {
    this.tick();
    this.closeCurrent();
    this.phase = "idle";
  }

  private closeCurrent(): void {
    const c = this.current;
    if (c && c.correct !== undefined) {
      this.done.push({ question_id: c.id, tier: c.tier, correct: c.correct, answer_ms: clamp(c.answerMs ?? 0, MAX_MS), review_ms: clamp(this.reviewMs, MAX_MS) });
    }
    this.current = null;
  }

  /** Everything answered so far, including a question whose explanation is still open. Does not end the run. */
  snapshot(): { answers: QuizAnswerSignal[]; total_ms: number } {
    this.tick();
    const answers = [...this.done];
    const c = this.current;
    if (c && c.correct !== undefined)
      answers.push({ question_id: c.id, tier: c.tier, correct: c.correct, answer_ms: clamp(c.answerMs ?? 0, MAX_MS), review_ms: clamp(this.reviewMs, MAX_MS) });
    return { answers, total_ms: clamp(this.total, MAX_RUN_MS) };
  }
}
