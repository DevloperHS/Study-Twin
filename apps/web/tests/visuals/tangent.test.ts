import { describe, expect, it } from "vitest";
import { clampX, derivative, DERIVATIVE_TEXT, f, fmt, halve, sampleCurve, secantSlope, startX, tangentSteps } from "@/visuals/tangent-explorer/math";
import { TANGENT_FUNCTIONS } from "@/visuals/tangent-explorer/schema";

const pts = (fn: (typeof TANGENT_FUNCTIONS)[number]) => (fn === "lnx" ? [0.3, 0.7, 1, 2.5, 3] : [-3, -1.7, -0.4, 0, 0.9, 2, 3]);

describe("tangent explorer maths", () => {
  it.each(TANGENT_FUNCTIONS)("exact derivative of %s matches numeric differentiation", (fn) => {
    for (const x of pts(fn)) {
      const h = 1e-5;
      const numeric = (f(fn, x + h) - f(fn, x - h)) / (2 * h);
      expect(derivative(fn, x)).toBeCloseTo(numeric, 5 - Math.max(0, Math.floor(Math.log10(Math.abs(numeric) + 1))));
    }
  });

  it("known values", () => {
    expect(derivative("x2", 1)).toBe(2);
    expect(derivative("x3", 2)).toBe(12);
    expect(derivative("sinx", 0)).toBe(1);
    expect(derivative("ex", 0)).toBe(1);
    expect(derivative("lnx", 4)).toBe(0.25);
  });

  it.each(TANGENT_FUNCTIONS)("the secant slope of %s becomes the tangent slope as h shrinks", (fn) => {
    const x0 = fn === "lnx" ? 1.5 : 0.8;
    let prev = Infinity;
    for (const h of [2, 1, 0.5, 0.25, 0.1, 0.05, 0.01]) {
      const err = Math.abs(secantSlope(fn, x0, h) - derivative(fn, x0));
      expect(err).toBeLessThan(prev + 1e-12);
      prev = err;
    }
    expect(prev).toBeLessThan(0.1);
  });

  it("secant slope is exactly (f(x0+h) - f(x0)) / h", () => {
    expect(secantSlope("x2", 1, 0.1)).toBeCloseTo(2.1, 12);
    expect(secantSlope("x2", 1, 1)).toBe(3);
    expect(secantSlope("x3", 1, 1)).toBe(7);
  });

  it("keeps the point inside the domain of ln x", () => {
    expect(clampX("lnx", -2)).toBeGreaterThan(0);
    expect(clampX("lnx", 2)).toBe(2);
    expect(clampX("x2", -2)).toBe(-2);
  });

  it("halves h but never below the smallest allowed value", () => {
    expect(halve(1)).toBe(0.5);
    expect(halve(0.012)).toBe(0.01);
    expect(halve(0.01)).toBe(0.01);
  });

  it("has a short list of starting points; a start index outside it is clamped", () => {
    expect(startX("x2", 0)).toBeTypeOf("number");
    expect(startX("x2", 99)).toBe(startX("x2", 3));
    for (const fn of TANGENT_FUNCTIONS) for (let i = 0; i < 4; i++) expect(clampX(fn, startX(fn, i))).toBe(startX(fn, i));
  });

  it("samples a curve with only finite points", () => {
    for (const fn of TANGENT_FUNCTIONS) {
      const c = sampleCurve(fn, "f", -3, 3, 60);
      expect(c.length).toBeGreaterThan(20);
      expect(c.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    }
    expect(sampleCurve("lnx", "f", -3, 3, 60).every((p) => p.x > 0)).toBe(true);
  });

  it("writes the worked steps with the computed numbers", () => {
    const s = tangentSteps("x2", 1, 0.1).join(" | ");
    expect(s).toContain(fmt(1.21)); // f(x0 + h)
    expect(s).toContain("2.1000"); // secant slope
    expect(s).toContain("2.0000"); // exact derivative
    expect(DERIVATIVE_TEXT.x2).toBe("2x");
  });
});
