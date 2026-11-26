import { describe, expect, it } from "vitest";
import { chainDerivative, chainParts, chainSteps, compose, innerDerivative, innerValue, numericCheck, outerDerivative, slipValue, startXFor } from "@/visuals/chain-rule-viewer/math";
import { INNER, OUTER } from "@/visuals/chain-rule-viewer/schema";
import { fmt } from "@/visuals/tangent-explorer/math";

const XS = [-2, -1.3, -0.5, 0, 0.4, 1, 1.9, 2];

describe("chain rule maths", () => {
  for (const o of OUTER)
    for (const i of INNER) {
      it(`d/dx ${o}(${i}) equals outer derivative times inner derivative and matches numeric differentiation`, () => {
        for (const x of XS) {
          expect(chainDerivative(o, i, x)).toBeCloseTo(outerDerivative(o, innerValue(i, x)) * innerDerivative(i, x), 10);
          const h = 1e-6;
          const numeric = (compose(o, i, x + h) - compose(o, i, x - h)) / (2 * h);
          const exact = chainDerivative(o, i, x);
          expect(Math.abs(numeric - exact)).toBeLessThan(1e-4 * (1 + Math.abs(exact)));
        }
      });
    }

  it("known value: d/dx sin(x²) at x = 1 is 2 cos 1", () => {
    expect(chainDerivative("sin", "x2", 1)).toBeCloseTo(2 * Math.cos(1), 12);
  });

  it("the common slip (forgetting the inner derivative) differs from the answer unless the inner derivative is 1", () => {
    expect(slipValue("sin", "x2", 1)).toBeCloseTo(Math.cos(1), 12);
    expect(slipValue("sin", "x2", 1)).not.toBeCloseTo(chainDerivative("sin", "x2", 1), 3);
  });

  it("numeric check agrees with the exact value", () => {
    for (const o of OUTER) for (const i of INNER) expect(numericCheck(o, i, 0.7).ok).toBe(true);
    const c = numericCheck("exp", "x3", 0.5);
    expect(c.exact).toBeCloseTo(chainDerivative("exp", "x3", 0.5), 12);
    expect(Math.abs(c.numeric - c.exact)).toBeLessThan(1e-4);
  });

  it("writes the parts with plain text for highlighting", () => {
    expect(chainParts("sin", "x2")).toEqual({ y: "sin(x²)", inner: "x²", outer: "sin u", outerDeriv: "cos(x²)", innerDeriv: "2x", product: "cos(x²) · 2x" });
    expect(chainParts("square", "two_x_plus_1").y).toBe("(2x + 1)²");
    expect(chainParts("exp", "x3").y).toBe("e^(x³)");
  });

  it("has five steps with the computed numbers, the last one is the numeric check", () => {
    const s = chainSteps("sin", "x2", 1);
    expect(s).toHaveLength(5);
    expect(s[3].body).toContain(fmt(2 * Math.cos(1)));
    expect(s[4].body).toContain(fmt(numericCheck("sin", "x2", 1).numeric));
  });

  it("start points are inside the allowed range", () => {
    for (let i = 0; i < 12; i++) expect(Math.abs(startXFor(i))).toBeLessThanOrEqual(2);
  });
});
