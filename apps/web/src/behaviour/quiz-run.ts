// Sends one chapter-quiz run to the server, which writes the quiz events (the browser may not send them itself).
// Best effort: the quiz never waits for it and never shows an error for it.
import { api, type S } from "@/src/lib/api";
import type { QuizTimer } from "./quiz-timing";

export type QuizRunBody = S["QuizRunIn"];
export type SendRun = (body: QuizRunBody) => Promise<unknown>;

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? `quiz-${crypto.randomUUID()}` : `quiz-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/** The body for the server, or null when nothing was answered (nothing to say). */
export function buildQuizRun(timer: QuizTimer, chapterId: string, served: number, finished: boolean, key: string = newKey()): QuizRunBody | null {
  const { answers, total_ms } = timer.snapshot();
  if (answers.length === 0 || served < 1) return null;
  return { idempotency_key: key, chapter_id: chapterId, served, finished: finished && answers.length === served, total_ms, answers };
}

export async function sendQuizRun(body: QuizRunBody, send: SendRun = api.quizRun): Promise<void> {
  try {
    await send(body);
  } catch {
    // A missing signal is fine; the student's quiz is not affected.
  }
}
