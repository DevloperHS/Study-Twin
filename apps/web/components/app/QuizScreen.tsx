"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buildQuizRun, sendQuizRun, type SendRun } from "@/src/behaviour/quiz-run";
import { QuizTimer } from "@/src/behaviour/quiz-timing";
import { useQuizPlan } from "@/src/behaviour/useQuizPlan";
import { quizBank } from "@/src/data/quiz";
import { TIERS, TIER_LABEL, type Question } from "@/src/data/quiz/types";
import { tex } from "@/src/lib/math";
import type { StudyOutcome } from "./StudyScreen";
import { Card, Empty, MainButton, Screen, SecondaryButton } from "./ui";

/** What the first question says about the study time, by how the study part ended. */
const STUDIED: Record<StudyOutcome, string> = {
  completed: "Time is up. Your study time was saved.",
  early: "You finished early. Your study time so far was saved.",
  unsaved: "You studied without saving the time.",
  failed: "Your study time could not be saved this time.",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isOutcome = (v: string | null): v is StudyOutcome => v !== null && v in STUDIED;

/**
 * The quiz route: reads how the study part ended from `?time=` (set by StudyScreen), and serves the quiz tailored to
 * what the student did in this chapter, or the fixed order when there is nothing to tailor from.
 */
export function QuizRoute(props: { slug: string; title: string }) {
  const params = useSearchParams();
  const t = params.get("time");
  const sess = params.get("session");
  const sessionId = sess && UUID.test(sess) ? sess : undefined;
  const plan = useQuizPlan(props.slug);
  if (!plan)
    return (
      <Screen title={`Quiz: ${props.title}`} back="/home">
        <p role="status" className="font-body text-sm text-muted">
          Getting your quiz ready…
        </p>
      </Screen>
    );
  return <QuizScreen {...props} bank={plan.questions} reasons={plan.reasons} summary={plan.summary} studied={isOutcome(t) ? t : undefined} sessionId={sessionId} />;
}

/** Text with inline formulas in $...$ drawn with KaTeX. */
function Rich({ text }: { text: string }) {
  const parts = text.split("$");
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <span key={i} dangerouslySetInnerHTML={{ __html: tex(p) }} /> : <span key={i}>{p}</span>))}
    </>
  );
}

/** Figures are our own static SVG strings from the question bank, never user input. */
function Figure({ svg }: { svg: string }) {
  return (
    <div
      className="mb-3 overflow-hidden rounded-2xl border border-chip bg-white p-2 [&>svg]:block [&>svg]:h-auto [&>svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/**
 * Chapter quiz after a study session. One question at a time, answers are checked on the phone
 * against the static bank. How long each answer took (tab visible only) goes to the server once per run,
 * when the quiz ends or the student leaves, as a learning signal. It never changes the score shown here.
 */
export function QuizScreen({
  slug,
  title,
  bank,
  studied,
  send,
  reasons,
  summary,
  sessionId,
}: {
  slug: string;
  title: string;
  bank?: Question[];
  studied?: StudyOutcome;
  send?: SendRun;
  /** Why each question is here (by question id), in numbers. Only set when the quiz is tailored. */
  reasons?: Record<string, string>;
  /** One line about how the quiz was put together, for the first question. */
  summary?: string;
  /** The study session this quiz follows. When set, the score screen goes on to that session's short note. */
  sessionId?: string;
}) {
  const questions = bank ?? quizBank(slug);
  const timer = useRef<QuizTimer | null>(null);
  timer.current ??= new QuizTimer(undefined, typeof document === "undefined" || document.visibilityState !== "hidden");
  const sent = useRef(false);
  const flush = useRef<(finished: boolean) => void>(() => undefined);
  // Kept current after every render, and declared before the effects that call it.
  useEffect(() => {
    flush.current = (finished: boolean) => {
      if (sent.current || !timer.current) return;
      const body = buildQuizRun(timer.current, slug, questions.length, finished, undefined, Object.fromEntries(questions.map((x) => [x.id, x.stem])));
      if (!body) return;
      sent.current = true;
      void sendQuizRun(body, send);
    };
  });
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState<Record<string, boolean>>({});
  const done = questions.length > 0 && index >= questions.length;
  const q = questions[index];
  const qid = q?.id;
  const qtier = q?.tier;

  useEffect(() => {
    const onVisible = () => timer.current?.setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  useEffect(() => {
    if (qid && qtier) timer.current?.show(qid, qtier);
  }, [qid, qtier]);
  useEffect(() => {
    if (done) flush.current(true);
  }, [done]);
  // Leaving part way: send what was answered so far (nothing is sent when no question was answered).
  useEffect(() => () => flush.current(false), []);

  const back = <MainButton href="/home">Back to chapters</MainButton>;
  // After a quiz that follows a study session, the short note opens again: the questions struggled with are listed there.
  const afterQuiz = sessionId ? <MainButton href={`/timer/note/${sessionId}`}>See your short note</MainButton> : back;

  if (questions.length === 0)
    return (
      <Screen title={`Quiz: ${title}`} back="/home" footer={back}>
        <Empty title="Quiz not ready yet">There are no quiz questions for {title} yet. The quiz will open here as soon as it is ready.</Empty>
      </Screen>
    );

  if (done) {
    const score = Object.values(right).filter(Boolean).length;
    return (
      <Screen title={`Quiz: ${title}`} back="/home" footer={afterQuiz}>
        <Card className="motion-enter">
          <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">Your score</p>
          <p role="status" className="mt-1 font-display text-3xl font-bold text-title">
            {score} / {questions.length}
          </p>
        </Card>
        <ul className="motion-stagger mt-4 flex flex-col gap-2">
          {TIERS.map((t) => {
            const all = questions.filter((x) => x.tier === t);
            if (all.length === 0) return null;
            const got = all.filter((x) => right[x.id]).length;
            return (
              <li key={t} className="flex items-center justify-between rounded-2xl bg-chip px-4 py-3 font-body text-sm text-title">
                <span>{TIER_LABEL[t]}</span>
                <span className="font-semibold">
                  {got} / {all.length}
                </span>
              </li>
            );
          })}
        </ul>
      </Screen>
    );
  }

  const checked = picked !== null;
  const next = () => {
    timer.current?.next();
    setPicked(null);
    setIndex(index + 1);
  };
  const choose = (i: number) => {
    if (checked) return;
    timer.current?.pick(i === q.answer);
    setPicked(i);
    setRight({ ...right, [q.id]: i === q.answer });
  };

  return (
    <Screen
      title={`Quiz: ${title}`}
      back="/home"
      footer={
        checked ? (
          <MainButton onClick={next}>{index + 1 === questions.length ? "See score" : "Next question"}</MainButton>
        ) : (
          <SecondaryButton disabled>Pick an answer</SecondaryButton>
        )
      }
    >
      {index === 0 && !checked && studied && <p className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">{STUDIED[studied]}</p>}
      {index === 0 && !checked && summary && <p className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">{summary}</p>}
      <p className="mb-2 font-body text-xs text-muted">
        Question {index + 1} of {questions.length} · {TIER_LABEL[q.tier]}
      </p>
      {reasons?.[q.id] && <p className="mb-2 font-body text-xs text-muted">{reasons[q.id]}</p>}
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-chip" aria-hidden="true">
        <div className="progress-fill h-full w-full bg-brand" style={{ transform: `scaleX(${(index + (checked ? 1 : 0)) / questions.length})` }} />
      </div>
      {/* Keyed by question, so each new question enters the same way. */}
      <div key={q.id} className="motion-enter">
        <p className="mb-3 font-body text-[15px] leading-6 text-title">
          <Rich text={q.stem} />
        </p>
        {q.figure && <Figure svg={q.figure} />}
        <div role="group" aria-label="Options" className="flex flex-col gap-2">
          {q.options.map((o, i) => {
            // A right answer lifts gently; a wrong pick shifts once. The other options stay still.
            const state = !checked ? "" : i === q.answer ? `border-brand bg-page ${i === picked ? "motion-pop" : ""}` : i === picked ? "motion-nudge border-[#b42318] bg-white" : "border-chip bg-white";
            return (
              <button
                key={i}
                type="button"
                onClick={() => choose(i)}
                disabled={checked}
                className={`press flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border-2 border-solid px-4 py-2 text-left font-body text-[15px] text-title outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand ${state || "border-chip bg-white"}`}
              >
                <span className="font-display font-semibold text-brand">{"ABCD"[i]}</span>
                <span className="min-w-0">
                  <Rich text={o} />
                </span>
              </button>
            );
          })}
        </div>
        {checked && (
          <div role="status" className="motion-enter mt-4 rounded-2xl bg-page px-4 py-3 font-body text-sm leading-5 text-title">
            <p className="font-display font-semibold">{picked === q.answer ? "Correct" : `Not correct. The answer is ${"ABCD"[q.answer]}.`}</p>
            <p className="mt-1">
              <Rich text={q.explanation} />
            </p>
          </div>
        )}
      </div>
    </Screen>
  );
}
