// Maths of the chain rule viewer: compositions y = f(g(x)) from a fixed whitelist, exact derivatives, a numeric check.
import { fmt } from "../tangent-explorer/math";
import type { INNER, OUTER } from "./schema";

export type Outer = (typeof OUTER)[number];
export type Inner = (typeof INNER)[number];

const OUT: Record<Outer, { f: (u: number) => number; d: (u: number) => number; text: string }> = {
  sin: { f: Math.sin, d: Math.cos, text: "sin u" },
  square: { f: (u) => u * u, d: (u) => 2 * u, text: "u²" },
  exp: { f: Math.exp, d: Math.exp, text: "eᵘ" },
  cube: { f: (u) => u * u * u, d: (u) => 3 * u * u, text: "u³" },
};
const INN: Record<Inner, { g: (x: number) => number; d: (x: number) => number; text: string; dtext: string }> = {
  x2: { g: (x) => x * x, d: (x) => 2 * x, text: "x²", dtext: "2x" },
  two_x_plus_1: { g: (x) => 2 * x + 1, d: () => 2, text: "2x + 1", dtext: "2" },
  x3: { g: (x) => x * x * x, d: (x) => 3 * x * x, text: "x³", dtext: "3x²" },
};

export const innerValue = (i: Inner, x: number) => INN[i].g(x);
export const innerDerivative = (i: Inner, x: number) => INN[i].d(x);
export const outerDerivative = (o: Outer, u: number) => OUT[o].d(u);
export const compose = (o: Outer, i: Inner, x: number) => OUT[o].f(INN[i].g(x));
export const chainDerivative = (o: Outer, i: Inner, x: number) => OUT[o].d(INN[i].g(x)) * INN[i].d(x);
/** The common slip: taking the outer derivative and forgetting to multiply by the inner derivative. */
export const slipValue = (o: Outer, i: Inner, x: number) => OUT[o].d(INN[i].g(x));

export function numericCheck(o: Outer, i: Inner, x: number): { exact: number; numeric: number; diff: number; ok: boolean } {
  const h = 1e-6;
  const numeric = (compose(o, i, x + h) - compose(o, i, x - h)) / (2 * h);
  const exact = chainDerivative(o, i, x);
  const diff = Math.abs(numeric - exact);
  return { exact, numeric, diff, ok: diff < 1e-4 * (1 + Math.abs(exact)) };
}

export function chainParts(o: Outer, i: Inner) {
  const inner = INN[i].text;
  const y = { sin: `sin(${inner})`, square: `(${inner})²`, exp: `e^(${inner})`, cube: `(${inner})³` }[o];
  const outerDeriv = { sin: `cos(${inner})`, square: `2(${inner})`, exp: `e^(${inner})`, cube: `3(${inner})²` }[o];
  const innerDeriv = INN[i].dtext;
  return { y, inner, outer: OUT[o].text, outerDeriv, innerDeriv, product: `${outerDeriv} · ${innerDeriv}` };
}

export type ChainStep = { title: string; body: string; /** which part of the formula to highlight */ highlight: "inner" | "outer" | "innerDeriv" | "outerDeriv" | "product" | "none" };

export function chainSteps(o: Outer, i: Inner, x: number): ChainStep[] {
  const p = chainParts(o, i);
  const u = INN[i].g(x);
  const c = numericCheck(o, i, x);
  return [
    { title: "Name the parts", body: `y = ${p.y}. The inner function is g(x) = ${p.inner}. The outer function is f(u) = ${p.outer}.`, highlight: "inner" },
    { title: "Outer derivative", body: `Differentiate the outer function and leave the inside alone: f′(g(x)) = ${p.outerDeriv}. At x = ${fmt(x)} the inside is u = ${fmt(u)}, so it equals ${fmt(OUT[o].d(u))}.`, highlight: "outerDeriv" },
    { title: "Inner derivative", body: `Differentiate the inside: g′(x) = ${p.innerDeriv}. At x = ${fmt(x)} it equals ${fmt(INN[i].d(x))}.`, highlight: "innerDeriv" },
    { title: "Multiply", body: `dy/dx = f′(g(x)) · g′(x) = ${p.product}. At x = ${fmt(x)}: ${fmt(OUT[o].d(u))} × ${fmt(INN[i].d(x))} = ${fmt(c.exact)}.`, highlight: "product" },
    { title: "Check with a number", body: `A tiny step either side of x = ${fmt(x)} gives a slope of ${fmt(c.numeric)}. The rule gave ${fmt(c.exact)}. ${c.ok ? "They agree." : "They differ."}`, highlight: "none" },
  ];
}

const STARTS = [1, -1, 0.5, 1.5, -0.5, 2, -2, 0, 0.8, -1.5, 1.2, 0.3];
/** The plan's `start` picks the starting x from a short list. */
export const startXFor = (start: number) => STARTS[Math.min(STARTS.length - 1, Math.max(0, Math.floor(start)))];
