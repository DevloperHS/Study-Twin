"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "./api";

export type Load<T> = { data: T | undefined; error: ApiError | undefined; loading: boolean; reload: () => void; setData: (d: T) => void };

/** Runs `fn` on mount and whenever `deps` change; `reload()` runs it again. Loading is derived, not stored. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []): Load<T> {
  const [tick, setTick] = useState(0);
  const key = JSON.stringify([tick, ...deps]);
  const [res, setRes] = useState<{ key: string; data?: T; error?: ApiError }>({ key: "" });
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => {
    let alive = true;
    fnRef.current().then(
      (data) => alive && setRes({ key, data }),
      (e) => alive && setRes((r) => ({ key, data: r.data, error: e instanceof ApiError ? e : new ApiError(0, "unknown", String(e?.message || e)) })),
    );
    return () => {
      alive = false;
    };
  }, [key]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const setData = useCallback((data: T) => setRes((r) => ({ ...r, data })), []);
  return { data: res.data, error: res.key === key ? res.error : undefined, loading: res.key !== key, reload, setData };
}
