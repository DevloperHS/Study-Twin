"use client";
import { useEffect, useRef, useState } from "react";
import { ApiFailure, apiFetch } from "@/lib/api";
import { runStartPath, type Run, type RunKind } from "@/lib/assess";

type State = { run: Run | null; error: ApiFailure | null };

/**
 * Starts (or resumes: the API returns the open run again) an assessment run once, when `body` is given and the
 * device is online. Never starts anything offline.
 */
export function useStartRun(kind: RunKind, body: object | null, online: boolean): State & { starting: boolean } {
  const [state, setState] = useState<State>({ run: null, error: null });
  const started = useRef(false);
  const key = JSON.stringify(body);
  useEffect(() => {
    if (!body || !online || started.current) return;
    started.current = true;
    apiFetch<Run>(runStartPath(kind), { method: "POST", body })
      .then((run) => setState({ run, error: null }))
      .catch((e) => {
        started.current = false;
        setState({ run: null, error: e instanceof ApiFailure ? e : new ApiFailure(0, "network", "Something went wrong. Please try again.") });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key, online]);
  return { ...state, starting: !!body && !state.run && !state.error };
}
