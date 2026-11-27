"use client";
// The visuals' only link to the rest of the app: the shared API client and its learning-signal queue.
// Paths are written as the API documents them (`/api/v1/...`); the shared client adds the prefix itself.
import { useEffect, useRef, useState } from "react";
import { request, sendEvent } from "@/src/lib/api";

export function apiFetch<T = unknown>(path: string): Promise<T> {
  return request<T>("GET", path.replace(/^\/api\/v1/, ""));
}

export type Signal = { type: "widget_interacted"; details: Record<string, string | number> };

export function recordSignal(signal: Signal): void {
  // `details` is free-form on the API side; the generated event type is narrower, so it is widened here once.
  sendEvent(signal as unknown as Parameters<typeof sendEvent>[0]);
}

const cache = new Map<string, { at: number; data: unknown }>();

/** A small stand-in for a query hook: runs `queryFn` once while `enabled`, keeps the answer for `staleTime` ms. */
export function useQuery<T>({ key, queryFn, enabled = true, staleTime = 0 }: { key: string; queryFn: () => Promise<T>; enabled?: boolean; staleTime?: number }): { data: T | undefined; error: unknown; isError: boolean; isPending: boolean } {
  const hit = cache.get(key);
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>({ key: "", data: undefined });
  const fn = useRef(queryFn);
  useEffect(() => {
    fn.current = queryFn;
  });
  useEffect(() => {
    if (!enabled) return;
    const fresh = cache.get(key);
    if (fresh && Date.now() - fresh.at < staleTime) return;
    let alive = true;
    fn.current().then(
      (data) => {
        cache.set(key, { at: Date.now(), data });
        if (alive) setState({ key, data });
      },
      (error) => alive && setState({ key, error }),
    );
    return () => {
      alive = false;
    };
  }, [key, enabled, staleTime]);
  const out = state.key === key ? { data: state.data, error: state.error } : { data: hit?.data as T | undefined, error: undefined };
  return { ...out, isError: out.error !== undefined, isPending: out.data === undefined && out.error === undefined };
}
