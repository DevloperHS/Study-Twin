// Sends one chapter-quiz run to the server, which writes the quiz events (the browser may not send them itself).
// Best effort: the quiz never waits for it and never shows an error for it.
import { api, type S } from "@/src/lib/api";
import type { QuizTimer } from "./quiz-timing";

export type QuizRunBody = S["QuizRunIn"];
export type SendRun = (body: QuizRunBody) => Promise<unknown>;

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? `quiz-${crypto.randomUUID()}` : `quiz-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** An answer this slow goes into the student's notes as a question they struggled with, even when it was right. */
export const SLOW_ANSWER_MS = 120_000;
const MAX_STEM = 2000;

/**
 * The body for the server, or null when nothing was answered (nothing to say).
 * `stems` is the text of each question by id. It is attached only to answers that were wrong or slow, so the server can
 * keep those questions in the short note; it is the app's own quiz text, never anything the student typed.
 */
export function buildQuizRun(timer: QuizTimer, chapterId: string, served: number, finished: boolean, key: string = newKey(), stems: Record<string, string> = {}): QuizRunBody | null {
  const { answers, total_ms } = timer.snapshot();
  if (answers.length === 0 || served < 1) return null;
  const withStems = answers.map((a) => {
    const stem = stems[a.question_id];
    return stem && (!a.correct || a.answer_ms >= SLOW_ANSWER_MS) ? { ...a, stem: stem.slice(0, MAX_STEM) } : a;
  });
  return { idempotency_key: key, chapter_id: chapterId, served, finished: finished && answers.length === served, total_ms, answers: withStems };
}

export async function sendQuizRun(body: QuizRunBody, send: SendRun = api.quizRun): Promise<void> {
  try {
    await send(body);
  } catch {
    // A missing signal is fine; the student's quiz is not affected.
  }
}
