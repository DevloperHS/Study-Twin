// Maths of the tangent explorer. Every number the widget shows is computed here from exact formulas for the whitelist.
// No text from content is ever evaluated: the function is chosen from a fixed list by name.
import type { TANGENT_FUNCTIONS } from "./schema";

export type Fn = (typeof TANGENT_FUNCTIONS)[number];

const F: Record<Fn, (x: number) => number> = {
  x2: (x) => x * x,
  x3: (x) => x * x * x,
  sinx: Math.sin,
  ex: Math.exp,
  lnx: Math.log,
};
const D: Record<Fn, (x: number) => number> = {
  x2: (x) => 2 * x,
  x3: (x) => 3 * x * x,
  sinx: Math.cos,
  ex: Math.exp,
  lnx: (x) => 1 / x,
};

export const FN_TEXT: Record<Fn, string> = { x2: "x²", x3: "x³", sinx: "sin x", ex: "eˣ", lnx: "ln x" };
export const DERIVATIVE_TEXT: Record<Fn, string> = { x2: "2x", x3: "3x²", sinx: "cos x", ex: "eˣ", lnx: "1/x" };

export const LN_MIN = 0.3;
export const H_MIN = 0.01;

export const f = (fn: Fn, x: number) => F[fn](x);
export const derivative = (fn: Fn, x: number) => D[fn](x);
export const secantSlope = (fn: Fn, x0: number, h: number) => (F[fn](x0 + h) - F[fn](x0)) / h;

/** ln x only exists for x > 0, so its point stays at or above LN_MIN. */
export const clampX = (fn: Fn, x: number) => (fn === "lnx" ? Math.max(LN_MIN, x) : x);
export const halve = (h: number) => Math.max(H_MIN, h / 2);

const STARTS: Record<Fn, [number, number, number, number]> = {
  x2: [1, -1, 2, 0.5],
  x3: [1, -1, 1.5, 0.5],
  sinx: [1, 0.5, 2, -1],
  ex: [0, 1, -1, 0.5],
  lnx: [1, 2, 0.5, 3],
};
/** The plan's `start` picks one of four starting points. */
export const startX = (fn: Fn, start: number) => STARTS[fn][Math.min(3, Math.max(0, Math.floor(start)))];

/** The window the plots show. */
export function viewFor(fn: Fn): { xmin: number; xmax: number } {
  return fn === "lnx" ? { xmin: 0, xmax: 4.5 } : { xmin: -3.2, xmax: 3.2 };
}

export function sampleCurve(fn: Fn, which: "f" | "df", xmin: number, xmax: number, n: number): { x: number; y: number }[] {
  const g = which === "f" ? F[fn] : D[fn];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const x = xmin + ((xmax - xmin) * i) / n;
    if (fn === "lnx" && x < 0.05) continue;
    const y = g(x);
    if (Number.isFinite(y)) out.push({ x, y });
  }
  return out;
}

/** Four digits after the point, never "-0.0000". */
export const fmt = (n: number) => n.toFixed(4).replace(/^-0\.0000$/, "0.0000");

export function tangentSteps(fn: Fn, x0: number, h: number): string[] {
  const sec = secantSlope(fn, x0, h);
  return [
    `The point: x = ${fmt(x0)}, f(x) = ${fmt(F[fn](x0))}.`,
    `A second point h = ${fmt(h)} further along: x + h = ${fmt(x0 + h)}, f(x + h) = ${fmt(F[fn](x0 + h))}.`,
    `Secant slope = (f(x + h) − f(x)) / h = ${fmt(sec)}.`,
    `The exact derivative f′(x) = ${DERIVATIVE_TEXT[fn]} gives ${fmt(D[fn](x0))}. The smaller h is, the closer the secant slope gets to it.`,
  ];
}
