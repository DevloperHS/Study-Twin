/**
 * Reads the motion tokens of app/globals.css from script, so timers that wait for an animation use the same
 * durations as the CSS. With reduced motion every wait is 0.
 */
export type MotionToken = "press" | "fast" | "base" | "slow";
const FALLBACK: Record<MotionToken, number> = { press: 120, fast: 160, base: 220, slow: 320 };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Duration of a motion token in ms (0 with reduced motion). */
export function motionMs(token: MotionToken): number {
  if (prefersReducedMotion()) return 0;
  if (typeof document === "undefined") return FALLBACK[token];
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--motion-${token}`).trim();
  const n = parseFloat(raw);
  if (!Number.isFinite(n)) return FALLBACK[token];
  return raw.endsWith("ms") ? n : raw.endsWith("s") ? n * 1000 : n;
}
