"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/src/lib/api";
import { ErrorBox, MainButton, PHONE, Screen, SecondaryButton } from "./ui";

/** Three study lengths (the API allows at most 60 minutes). */
export const STUDY_MINUTES = [15, 25, 45] as const;

/** How the study part ended; the quiz says so on its first question (see QuizScreen). */
export type StudyOutcome = "completed" | "early" | "unsaved" | "failed";

/**
 * Chapter study: pick a time → the notes open with a timer (POST /sessions; the server keeps the time) →
 * when time is up the session ends as completed, with "Finish now" as interrupted, and the quiz opens.
 * Leaving the notes another way (Back) ends the server session as interrupted, so none is left running.
 */
export function StudyScreen({ slug, title, src }: { slug: string; title: string; src: string }) {
  const router = useRouter();
  const [mins, setMins] = useState<number>(25);
  const [run, setRun] = useState<{ id: string | null; endAt: number; total: number } | null>(null);
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);

  async function start(saved = true) {
    setBusy(true);
    setErr(undefined);
    try {
      const s = saved ? await api.startSession({ planned_minutes: mins, goal: `Study ${title}`.slice(0, 200) }) : null;
      const total = s ? s.remaining_seconds : mins * 60;
      setRun({ id: s?.id ?? null, endAt: Date.now() + total * 1000, total });
    } catch (e) {
      setErr(e as ApiError);
    }
    setBusy(false);
  }

  if (run) return <Studying title={title} src={src} run={run} onDone={(o) => router.replace(`/study/${slug}/quiz?time=${o}`)} />;

  return (
    <Screen
      title={title}
      back="/home"
      footer={
        <MainButton disabled={busy} onClick={() => start()}>
          {busy ? "Starting…" : `Start ${mins} minutes`}
        </MainButton>
      }
    >
      <h2 className="font-display text-lg font-bold text-title">How long do you want to study?</h2>
      <p className="mt-1 font-body text-sm text-muted">The notes open with a timer. When the time is up, the quiz for this chapter opens.</p>
      <div role="radiogroup" aria-label="Study time" className="mt-5 grid grid-cols-3 gap-3">
        {STUDY_MINUTES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mins === m}
            onClick={() => setMins(m)}
            className={`press flex h-24 cursor-pointer flex-col items-center justify-center rounded-3xl border-2 font-display outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand ${
              mins === m ? "border-brand bg-brand text-white" : "border-chip bg-white text-title"
            }`}
          >
            <span className="text-3xl leading-none font-bold">{m}</span>
            <span className="mt-1 text-xs font-medium">minutes</span>
          </button>
        ))}
      </div>
      <p className="mt-4 font-body text-xs text-muted">This is an in-app focus aid only. It does not lock your phone or block other apps.</p>
      {err && (
        <div className="motion-enter mt-4 flex flex-col gap-2">
          <ErrorBox error={err} />
          <SecondaryButton onClick={() => start(false)}>Study without saving the time</SecondaryButton>
        </div>
      )}
    </Screen>
  );
}

function fmt(sec: number) {
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

export function Studying({ title, src, run, onDone }: { title: string; src: string; run: { id: string | null; endAt: number; total: number }; onDone: (o: StudyOutcome) => void }) {
  const [left, setLeft] = useState(run.total);
  const done = useRef(false);
  const finishRef = useRef<(early: boolean) => void>(() => {});
  useEffect(() => {
    finishRef.current = (early) => {
      if (done.current) return;
      done.current = true;
      if (!run.id) return onDone("unsaved");
      api.endSession(run.id, early ? "interrupted" : "completed").then(
        () => onDone(early ? "early" : "completed"),
        () => onDone("failed"),
      );
    };
  });
  // Leaving mid-session (Back, another link): end it on the server as interrupted. The end waits one tick so
  // React's development double mount (unmount + mount right away) does not end it.
  const leave = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    clearTimeout(leave.current);
    const id = run.id;
    return () => {
      leave.current = setTimeout(() => {
        if (done.current || !id) return;
        done.current = true;
        api.endSession(id, "interrupted").catch(() => {
          // Best effort: the timer screen shows a session left running, with End.
        });
      }, 0);
    };
  }, [run.id]);
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, Math.round((run.endAt - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) {
        clearInterval(t);
        finishRef.current(false);
      }
    }, 500);
    return () => clearInterval(t);
  }, [run.endAt]);

  return (
    <div className={PHONE}>
      <header className="flex h-14 shrink-0 items-center gap-2 bg-brand px-3 pt-[env(safe-area-inset-top)] text-white">
        <h1 className="min-w-0 flex-1 truncate font-display text-base font-semibold">{title}</h1>
        <span role="timer" aria-label={`${Math.ceil(left / 60)} minutes left`} className="rounded-full bg-white/15 px-3 py-1 font-display text-sm font-semibold tabular-nums">
          {fmt(left)}
        </span>
        <button
          type="button"
          onClick={() => finishRef.current(true)}
          className="press min-h-11 cursor-pointer rounded-full border-0 bg-white px-4 font-display text-sm font-semibold text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-white"
        >
          Finish now
        </button>
      </header>
      <div aria-hidden="true" className="h-1 shrink-0 bg-chip">
        <div className="h-full w-full bg-accent progress-fill" style={{ transform: `scaleX(${run.total ? 1 - left / run.total : 0})` }} />
      </div>
      <iframe title={`${title} notes`} src={src} allow="autoplay" className="min-h-0 w-full flex-1 border-0" />
    </div>
  );
}

