"use client";

import { useState, type ReactNode } from "react";
import { ApiError, type RunKind } from "@/src/lib/api";
import { startProblem, type Run } from "@/src/lib/assess";
import { RunPlayer, type Finished } from "./RunPlayer";
import { Empty, ErrorBox, MainButton, OfflineNote, Screen, useOnline } from "./ui";

/**
 * Intro + "Start" for a run. Starting asks the API, which resumes the open run for the same thing
 * (so a closed app carries on where it stopped). Then the run plays here with RunPlayer.
 */
export function StartRun({
  kind,
  title,
  back,
  intro,
  startLabel,
  start,
  finished,
  skippable,
  notReady,
}: {
  kind: RunKind;
  title: string;
  back: string;
  intro: ReactNode;
  startLabel: string;
  start: () => Promise<Run>;
  finished: (run: Run) => Finished;
  skippable?: boolean;
  /** Shown instead of the Start button while what is needed to start is loading or missing. */
  notReady?: ReactNode;
}) {
  const online = useOnline();
  const [runId, setRunId] = useState<string>();
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);

  if (runId) return <RunPlayer kind={kind} runId={runId} title={title} back={back} skippable={skippable} finished={finished} />;

  const go = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      setRunId((await start()).id);
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  };
  const plain = err && startProblem(err.code);
  return (
    <Screen
      title={title}
      back={back}
      footer={notReady ? undefined : <MainButton disabled={busy || !online || !!plain} onClick={go}>{busy ? "Starting…" : startLabel}</MainButton>}
    >
      <OfflineNote what="Questions" />
      <div className="flex flex-col gap-3 font-body text-[15px] leading-6 text-title">{intro}</div>
      {notReady && <div className="mt-4">{notReady}</div>}
      {plain && (
        <div className="mt-4">
          <Empty title="Not available yet">{plain}</Empty>
        </div>
      )}
      {err && !plain && (
        <div className="mt-4">
          <ErrorBox error={err} retry={go} />
        </div>
      )}
    </Screen>
  );
}
