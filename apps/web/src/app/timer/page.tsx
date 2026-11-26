"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { apiFetch } from "@/lib/api";
import { lastLesson, type LastLesson } from "@/lib/progress";
import { markTopicCompleted } from "@/lib/milestone";
import { rememberSession } from "@/lib/session-id";
import { keys, type SessionView } from "@/lib/queries";
import { formatClock, remainingNow } from "@/lib/timer";

type Current = { session: SessionView | null };

const secondary = "min-h-11 rounded-lg border border-black bg-white px-4 font-semibold";

function useClock(view: SessionView | null, receivedAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (view?.status !== "active") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [view?.status]);
  return view ? remainingNow(view, receivedAt, Math.max(now, receivedAt)) : 0;
}

function TimerBody() {
  const qc = useQueryClient();
  const current = useQuery({
    queryKey: keys.session,
    queryFn: () => apiFetch<Current>("/api/v1/sessions/current"),
    refetchInterval: (q) => (q.state.data?.session?.status === "active" ? 15_000 : false),
  });
  const [goal, setGoal] = useState("");
  const [minutes, setMinutes] = useState(25);
  const [finished, setFinished] = useState<SessionView | null>(null);
  const [last, setLast] = useState<LastLesson | null>(null);
  useEffect(() => setLast(lastLesson()), []);

  const store = (s: SessionView | null) => qc.setQueryData<Current>(keys.session, { session: s });
  const start = useMutation({
    mutationFn: () =>
      apiFetch<SessionView>("/api/v1/sessions", { method: "POST", body: { goal: goal.trim() || null, planned_minutes: minutes } }),
    onSuccess: (s) => {
      setFinished(null);
      rememberSession(s.id);
      store(s);
    },
  });
  const act = useMutation({
    mutationFn: ({ id, what, body }: { id: string; what: "pause" | "resume" | "end"; body?: object }) =>
      apiFetch<SessionView>(`/api/v1/sessions/${id}/${what}`, { method: "POST", body: body ?? {} }),
    onSuccess: (s, v) => {
      if (v.what === "end" || s.status === "completed" || s.status === "interrupted") {
        setFinished(s);
        store(null);
        if (s.status === "completed") markTopicCompleted();
      } else store(s);
    },
  });

  const session = current.data?.session ?? null;
  const receivedAt = current.dataUpdatedAt;
  const left = useClock(session, receivedAt);

  // The server completes the session when the planned time is used; ask it once the local clock hits zero.
  useEffect(() => {
    if (session?.status === "active" && left === 0) void current.refetch();
  }, [left, session?.status, current]);
  // If the server closed the session by itself (time used up), show how it ended.
  const [lastId, setLastId] = useState<string | null>(null);
  useEffect(() => {
    if (session) setLastId(session.id);
    else if (lastId && !finished) {
      const id = lastId;
      setLastId(null);
      apiFetch<SessionView>(`/api/v1/sessions/${id}`)
        .then((s) => {
          setFinished(s);
          if (s.status === "completed") markTopicCompleted();
        })
        .catch(() => undefined);
    }
  }, [session, lastId, finished]);

  const error = start.error ?? act.error;

  return (
    <QueryGate query={current} what="your timer">
      {() => (
        <>
          <p className="mt-0 text-muted" data-testid="timer-honesty">
            This timer is a focus aid inside the app. It cannot block other apps or silence your notifications.
          </p>

          {session ? (
            <section aria-label="Study session" className="my-8 text-center">
              {session.goal ? <p className="m-0 text-lg">Goal: {session.goal}</p> : null}
              <p
                data-testid="timer-clock"
                data-tracked-number
                className="my-2 text-[4rem] font-bold leading-none tracking-tight text-accent"
                role="timer"
                aria-label={`${formatClock(left)} left`}
              >
                {formatClock(left)}
              </p>
              <p data-testid="timer-status" className="m-0 text-muted" role="status">
                {session.status === "paused" ? "Paused" : "Running"} · {session.planned_minutes} minute session
              </p>
              <div className="mt-6 flex justify-center">
                <button type="button" className={secondary} disabled={act.isPending} onClick={() => act.mutate({ id: session.id, what: "end", body: { outcome: "interrupted" } })}>
                  End session
                </button>
              </div>
            </section>
          ) : finished ? (
            <section aria-label="Session finished" className="my-8 text-center" data-testid="timer-finished">
              <p className="m-0 text-lg">{finished.status === "completed" ? "Session complete" : "Session ended"}</p>
              <p data-tracked-number className="my-2 text-[3rem] font-bold leading-none text-accent">{Math.round(finished.active_seconds / 60)}</p>
              <p className="m-0 text-muted">minutes studied</p>
              <p className="mt-4 text-muted" data-testid="timer-test-offer">
                Next, take the topic test to see what stuck. It needs internet, and you can stop and carry on later.
              </p>
            </section>
          ) : (
            <form
              id="start-form"
              className="my-6 flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                start.mutate();
              }}
            >
              <label className="flex flex-col gap-1 font-medium">
                Goal for this session
                <input
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  maxLength={200}
                  placeholder="For example: finish the chain rule"
                  className="min-h-12 rounded-lg border border-black px-3 text-base"
                />
              </label>
              <label className="flex flex-col gap-1 font-medium">
                Minutes (1 to 60)
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  required
                  value={minutes}
                  onChange={(e) => setMinutes(Math.min(60, Math.max(1, Number(e.target.value) || 1)))}
                  className="min-h-12 w-32 rounded-lg border border-black px-3 text-base"
                />
              </label>
            </form>
          )}

          {error ? (
            <p role="alert" className="mt-2">
              {error.message}
            </p>
          ) : null}

          {session ? (
            session.status === "paused" ? (
              <MainButton onClick={() => act.mutate({ id: session.id, what: "resume" })} busy={act.isPending}>
                Resume
              </MainButton>
            ) : (
              <MainButton onClick={() => act.mutate({ id: session.id, what: "pause" })} busy={act.isPending}>
                Pause
              </MainButton>
            )
          ) : finished ? (
            last ? (
              <MainButton href={`/test?concept=${last.conceptId}`}>Take the topic test: {last.name}</MainButton>
            ) : (
              <MainButton href="/" note="Open a topic first, then its test is offered here.">
                Pick a topic
              </MainButton>
            )
          ) : (
            <MainButton type="submit" form="start-form" busy={start.isPending}>
              Start session
            </MainButton>
          )}
        </>
      )}
    </QueryGate>
  );
}

export default function TimerPage() {
  return (
    <Screen title="Study timer">
      <TimerBody />
    </Screen>
  );
}
