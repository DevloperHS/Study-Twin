"use client";
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const media = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : null);

function subscribe(on: () => void): () => void {
  const q = media();
  q?.addEventListener("change", on);
  return () => q?.removeEventListener("change", on);
}

/** True when the student asked the device to reduce motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => media()?.matches ?? false, () => false);
}
