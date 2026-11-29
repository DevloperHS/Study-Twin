"use client";

import { useState } from "react";
import { quizBank } from "@/src/data/quiz";
import { TIERS, TIER_LABEL, type Question } from "@/src/data/quiz/types";
import { tex } from "@/src/lib/math";
import { Card, Empty, MainButton, Screen, SecondaryButton } from "./ui";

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
 * against the static bank. Nothing is sent to the API.
 */
export function QuizScreen({ slug, title, bank }: { slug: string; title: string; bank?: Question[] }) {
  const questions = bank ?? quizBank(slug);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState<Record<string, boolean>>({});
  const done = questions.length > 0 && index >= questions.length;
  const q = questions[index];

  const back = <MainButton href="/home">Back to chapters</MainButton>;

  if (questions.length === 0)
    return (
      <Screen title={`Quiz: ${title}`} back="/home" footer={back}>
        <Empty title="Quiz not ready yet">There are no quiz questions for {title} yet. The quiz will open here as soon as it is ready.</Empty>
      </Screen>
    );

  if (done) {
    const score = Object.values(right).filter(Boolean).length;
    return (
      <Screen title={`Quiz: ${title}`} back="/home" footer={back}>
        <Card>
          <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">Your score</p>
          <p role="status" className="mt-1 font-display text-3xl font-bold text-title">
            {score} / {questions.length}
          </p>
        </Card>
        <ul className="mt-4 flex flex-col gap-2">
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
    setPicked(null);
    setIndex(index + 1);
  };
  const choose = (i: number) => {
    if (checked) return;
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
      {index === 0 && !checked && (
        <p className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">Time is up. Your study time was saved.</p>
      )}
      <p className="mb-2 font-body text-xs text-muted">
        Question {index + 1} of {questions.length} · {TIER_LABEL[q.tier]}
      </p>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-chip" aria-hidden="true">
        <div className="h-full bg-brand" style={{ width: `${(index / questions.length) * 100}%` }} />
      </div>
      <p className="mb-3 font-body text-[15px] leading-6 text-title">
        <Rich text={q.stem} />
      </p>
      {q.figure && <Figure svg={q.figure} />}
      <div role="group" aria-label="Options" className="flex flex-col gap-2">
        {q.options.map((o, i) => {
          const state = !checked ? "" : i === q.answer ? "border-brand bg-page" : i === picked ? "border-[#b42318] bg-white" : "border-chip";
          return (
            <button
              key={i}
              type="button"
              onClick={() => choose(i)}
              disabled={checked}
              aria-label={`Option ${"ABCD"[i]}`}
              className={`flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border-2 border-solid px-4 py-2 text-left font-body text-[15px] text-title outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand ${state || "border-chip bg-white"}`}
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
        <div role="status" className="mt-4 rounded-2xl bg-page px-4 py-3 font-body text-sm leading-5 text-title">
          <p className="font-display font-semibold">{picked === q.answer ? "Correct" : `Not correct. The answer is ${"ABCD"[q.answer]}.`}</p>
          <p className="mt-1">
            <Rich text={q.explanation} />
          </p>
        </div>
      )}
    </Screen>
  );
}
