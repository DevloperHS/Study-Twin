"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";
import { Chip, Confirm, ErrorBox, Loading, MainButton, Muted, OfflineNote, Screen, SecondaryButton } from "./ui";

const MINUTES = [15, 25, 45, 60];

/** Study timer (POST /sessions, GET /sessions/current, pause/resume/end). The server keeps the time; max 60 minutes. */
export function TimerScreen() {
  const router = useRouter();
  const cur = useLoad(async () => ({ ...(await api.currentSession()), at: Date.now() }), []);
  const [view, setView] = useState<{ s: S["SessionView"] | null; at: number }>();
  const s = view !== undefined ? view.s : (cur.data?.session ?? null);
  const at = view?.at ?? cur.data?.at ?? 0;
  const [goal, setGoal] = useState("");
  const [mins, setMins] = useState(25);
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [ended, setEnded] = useState<S["SessionView"]>();
  const [now, setNow] = useState(0);
  const left = !s ? undefined : s.status !== "active" ? s.remaining_seconds : Math.max(0, Math.round(s.remaining_seconds - (Math.max(now, at) - at) / 1000));

  async function act(fn: () => Promise<S["SessionView"]>) {
    setBusy(true);
    setErr(undefined);
    try {
      const v = await fn();
      if (v.status === "active" || v.status === "paused") setView({ s: v, at: Date.now() });
      else {
        setView({ s: null, at: Date.now() });
        setEnded(v);
        router.push(`/timer/note/${v.id}`); // the session is over: show its short note
      }
    } catch (e) {
      setErr(e as ApiError);
    }
    setBusy(false);
  }

  // Tick while active; when time is up, end it as completed.
  const sid = s?.status === "active" ? s.id : undefined;
  const actRef = useRef(act);
  useEffect(() => {
    actRef.current = act;
  });
  useEffect(() => {
    if (!sid || !s) return;
    const endAt = at + s.remaining_seconds * 1000;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= endAt) {
        clearInterval(t);
        void actRef.current(() => api.endSession(sid, "completed"));
      }
    }, 1000);
    return () => clearInterval(t);
  }, [sid, at, s]);

  return (
    <Screen
      title="Study timer"
      back="/home"
      right={
        <Link href="/notes" aria-label="Notes" className="press flex size-12 shrink-0 items-center justify-center rounded-full text-xl outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-brand">
          <span aria-hidden="true">📝</span>
        </Link>
      }
      footer={
        s ? (
          <div className="flex gap-2">
            {s.status === "active" ? (
              <SecondaryButton disabled={busy} onClick={() => act(() => api.pauseSession(s.id))}>Pause</SecondaryButton>
            ) : (
              <SecondaryButton disabled={busy} onClick={() => act(() => api.resumeSession(s.id))}>Resume</SecondaryButton>
            )}
            <MainButton disabled={busy} onClick={() => setEnding(true)}>End</MainButton>
          </div>
        ) : cur.data || view?.s === null ? (
          <MainButton disabled={busy} onClick={() => act(() => api.startSession({ planned_minutes: mins, goal: goal.trim() || null }))}>
            Start {mins} minutes
          </MainButton>
        ) : undefined
      }
    >
      <OfflineNote what="The study timer" />
      <p className="mb-4 rounded-2xl bg-page px-4 py-3 font-body text-sm leading-5 text-title">
        This is an in-app focus aid only. It does not lock your phone or block other apps.
      </p>
      {cur.loading && view === undefined && <Loading />}
      {cur.error && view === undefined && <ErrorBox error={cur.error} retry={cur.reload} />}
      {err && <div className="mb-3"><ErrorBox error={err} /></div>}
      {ended && !s && (
        <p role="status" className="motion-enter mb-4 font-body text-sm text-title">
          Session {ended.status === "completed" ? "finished" : "ended"}: {Math.round(ended.active_seconds / 60)} minutes of study.
        </p>
      )}
      {ended && !s && (
        <div className="mb-4"><MainButton href={`/timer/note/${ended.id}`}>See your short note</MainButton></div>
      )}
      {s ? (
        <div className="motion-enter flex flex-col items-center gap-2 py-6">
          <p className="font-body text-sm text-muted">{s.status === "paused" ? "Paused" : "Studying"}</p>
          <p
            aria-live="off"
            role="timer"
            className={`font-display text-6xl font-bold text-title tabular-nums transition-opacity duration-(--motion-base) ${s.status === "paused" ? "opacity-55" : ""}`}
          >
            {fmt(left ?? s.remaining_seconds)}
          </p>
          <p className="font-body text-sm text-muted">left of {s.planned_minutes} minutes</p>
          {s.goal && <p className="mt-2 text-center font-body text-[15px] text-title">Goal: {s.goal}</p>}
        </div>
      ) : (cur.data || view?.s === null) && (
        <>
          <label className="block font-body text-sm text-title">
            Goal for this session (optional)
            <input value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={200} placeholder="e.g. Finish the derivative lesson" className="mt-1 block min-h-12 w-full rounded-[24px] border-2 border-chip px-4 font-body text-[15px]" />
          </label>
          <p className="mt-4 mb-2 font-body text-sm text-title">How long?</p>
          <div role="radiogroup" aria-label="Minutes" className="flex flex-wrap gap-2">
            {MINUTES.map((m) => (
              <Chip key={m} role="radio" aria-checked={mins === m} on={mins === m} onClick={() => setMins(m)}>{m} min</Chip>
            ))}
          </div>
          <div className="mt-2"><Muted>At most 60 minutes. Take a break after.</Muted></div>
        </>
      )}
      <Confirm
        open={ending}
        title="End this session?"
        body="Did you finish what you planned?"
        confirm="Yes, I finished"
        tone="brand"
        busy={busy}
        cancelLabel="Keep studying"
        extra={
          <SecondaryButton
            disabled={busy}
            onClick={() => {
              setEnding(false);
              if (s) void act(() => api.endSession(s.id, "interrupted"));
            }}
          >
            No, I stopped early
          </SecondaryButton>
        }
        // Cancel, Escape, a tap outside or dragging the sheet down only close it: the session keeps going.
        onClose={() => setEnding(false)}
        onConfirm={() => {
          setEnding(false);
          if (s) void act(() => api.endSession(s.id, "completed"));
        }}
      />
    </Screen>
  );
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

