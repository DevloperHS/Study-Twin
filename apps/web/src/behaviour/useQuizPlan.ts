"use client";

import { useEffect, useState } from "react";
import { quizBank } from "@/src/data/quiz";
import { api } from "@/src/lib/api";
import { planQuiz, type QuizPlan } from "./quiz-plan";

/**
 * How long the quiz waits for the server before it serves the fixed order. Each behaviour call took 2 to 3 seconds on the
 * real database, so a shorter wait silently dropped the tailoring (found by testing a second chapter).
 */
export const PLAN_WAIT_MS = 8000;

/**
 * The quiz for a chapter, tailored to what the student did, or the fixed order when that cannot be had
 * (no data yet, offline, slow, or an error). `null` only while it is being worked out.
 */
export function useQuizPlan(slug: string): QuizPlan | null {
  const [plan, setPlan] = useState<QuizPlan | null>(null);
  useEffect(() => {
    let live = true;
    const bank = quizBank(slug);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PLAN_WAIT_MS);
    });
    const load = Promise.all([api.behaviourProfile(slug), api.behaviourFlags(slug)]).catch(() => null);
    void Promise.race([load, timeout]).then((got) => {
      clearTimeout(timer);
      if (live) setPlan(got ? planQuiz(bank, got[0], got[1]) : planQuiz(bank, null, null));
    });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [slug]);
  return plan;
}
