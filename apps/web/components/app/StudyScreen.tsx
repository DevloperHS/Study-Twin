"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useNotesSignals } from "@/src/behaviour/useNotesSignals";
import { ApiError, api } from "@/src/lib/api";
import { ErrorBox, PHONE, Screen, SecondaryButton } from "./ui";

/** Three study lengths: 15 minutes, 25 minutes, 1 hour (the API allows at most 60 minutes). */
export const STUDY_MINUTES = [15, 25, 60] as const;

/** How the study part ended; the quiz says so on its first question (see QuizScreen). */
export type StudyOutcome = "completed" | "early" | "unsaved" | "failed";

/**
 * Chapter study: tap a time (15 min, 25 min or 1 hour) → the notes open with a timer (POST /sessions; the server keeps the time) →
 * when time is up the session ends as completed, with "Finish now" as interrupted, and the session's short note opens, then the quiz.
 * Leaving the notes another way (Back) ends the server session as interrupted, so none is left running.
 */
export function StudyScreen({ slug, title, src }: { slug: string; title: string; src: string }) {
  const router = useRouter();
  const [mins, setMins] = useState<number>(25);
  const [run, setRun] = useState<{ id: string | null; endAt: number; total: number } | null>(null);
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);

  async function start(m: number, saved = true) {
    setMins(m);
    setBusy(true);
    setErr(undefined);
    try {
      const s = saved ? await api.startSession({ planned_minutes: m, goal: `Study ${title}`.slice(0, 200) }) : null;
      const total = s ? s.remaining_seconds : m * 60;
      setRun({ id: s?.id ?? null, endAt: endsAt(total), total });
    } catch (e) {
      setErr(e as ApiError);
    }
    setBusy(false);
  }

  // The study session is over: its short note opens first (when the time was saved), then "Start quiz" goes on to the quiz.
  function finished(o: StudyOutcome) {
    const quiz = `/study/${slug}/quiz?time=${o}${run?.id ? `&session=${run.id}` : ""}`;
    router.replace(run?.id && (o === "completed" || o === "early") ? `/timer/note/${run.id}?next=${encodeURIComponent(quiz)}` : quiz);
  }

  if (run) return <Studying title={title} src={src} run={run} onDone={finished} />;

  return (
    <Screen
      title={title}
      back="/home"
      footer={
        <div className="flex justify-end">
          <Link
            href="/notes"
            aria-label="Notes"
            className="press flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-brand shadow-[0_3px_10px_rgba(0,0,0,0.18)] outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
              <path d="M14 3v5h5M9 13h6M9 17h4" />
            </svg>
          </Link>
        </div>
      }
    >
      <div className="flex min-h-full flex-col items-center justify-center px-2 py-8 text-center">
        <h2 className="font-display text-[26px] leading-8 font-bold text-title">How long do you want to study?</h2>
        <p className="mt-3 font-body text-[15px] leading-6 text-muted">Tap a time. The notes open with a timer.</p>
        <div role="group" aria-label="Study time" className="mt-10 flex w-full items-center justify-center gap-5">
          {STUDY_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              disabled={busy}
              aria-label={`Start ${m === 60 ? "1 hour" : `${m} minutes`}`}
              onClick={() => start(m)}
              className={`press flex size-[88px] shrink-0 cursor-pointer flex-col items-center justify-center rounded-full border-0 bg-white font-display text-brand shadow-[0_3px_10px_rgba(0,0,0,0.18)] outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-default ${
                busy && mins === m ? "opacity-60" : ""
              }`}
            >
              <span className="text-[34px] leading-none font-semibold">{m === 60 ? 1 : m}</span>
              <span className="mt-1 text-xs font-medium text-muted">{m === 60 ? "hour" : "min"}</span>
            </button>
          ))}
        </div>
        {busy && <p role="status" className="mt-6 font-body text-sm text-muted">Starting…</p>}
        {err && (
          <div className="motion-enter mt-6 flex w-full flex-col gap-2 text-left">
            <ErrorBox error={err} />
            <SecondaryButton onClick={() => start(mins, false)}>Study without saving the time</SecondaryButton>
          </div>
        )}
        <button
          type="button"
          onClick={() => router.push("/home")}
          className="press mt-10 min-h-11 cursor-pointer rounded-full border-0 bg-transparent px-6 font-display text-base font-semibold tracking-wide text-brand uppercase outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
        >
          Cancel
        </button>
        <p className="mt-8 font-body text-xs text-muted">This is an in-app focus aid only. It does not lock your phone or block other apps.</p>
      </div>
    </Screen>
  );
}

/** When a run of `sec` seconds started now ends (kept out of the component for the React compiler). */
function endsAt(sec: number) {
  return Date.now() + sec * 1000;
}

function fmt(sec: number) {
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

export function Studying({ title, src, run, onDone }: { title: string; src: string; run: { id: string | null; endAt: number; total: number }; onDone: (o: StudyOutcome) => void }) {
  const [left, setLeft] = useState(run.total);
  const frame = useRef<HTMLIFrameElement>(null);
  useNotesSignals(frame);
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
      <iframe ref={frame} title={`${title} notes`} src={src} allow="autoplay" className="min-h-0 w-full flex-1 border-0" />
    </div>
  );
}

