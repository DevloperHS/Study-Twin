"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import type { Run, RunKind } from "./assess";

type State = { run: Run | null; error: ApiError | null };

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
    api
      .startRun(kind, body)
      .then((run) => setState({ run, error: null }))
      .catch((e) => {
        started.current = false;
        setState({ run: null, error: e instanceof ApiError ? e : new ApiError(0, "network", "Something went wrong. Please try again.") });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key, online]);
  return { ...state, starting: !!body && !state.run && !state.error };
}
