import { describe, expect, it } from "vitest";
import { Counter } from "@/src/visuals/report";
import { applyDrag, applyKey, INITIAL_ROTATION, isFullTurn, KEY_STEP_DEG } from "@/src/visuals/shared/rotate3d";
import { parsePlan, mergeParams, DEFAULT_PLAN } from "@/src/visuals/plan";

describe("interaction counter", () => {
  it("adds up repeated actions and empties after a flush", () => {
    const c = new Counter();
    c.add("stepped");
    c.add("stepped");
    c.add("stepped");
    c.add("reset");
    expect(c.flush()).toEqual([
      { action: "stepped", count: 3 },
      { action: "reset", count: 1 },
    ]);
    expect(c.flush()).toEqual([]);
  });
});

describe("rotation state", () => {
  it("a drag turns the view and is never clamped, so a full 360 degrees is possible", () => {
    let r = INITIAL_ROTATION;
    for (let i = 0; i < 10; i++) r = applyDrag(r, 200, 0);
    expect(Math.abs(r.yaw)).toBeGreaterThan(360);
  });
  it("arrow keys turn by a fixed step and 360 degrees brings the view back", () => {
    let r = INITIAL_ROTATION;
    for (let i = 0; i < 360 / KEY_STEP_DEG; i++) r = applyKey(r, "ArrowRight")!;
    expect(r.yaw).toBe(360);
    expect(isFullTurn(r)).toBe(true);
    expect(applyKey(INITIAL_ROTATION, "ArrowUp")!.pitch).toBe(-KEY_STEP_DEG);
    expect(applyKey(INITIAL_ROTATION, "a")).toBeNull();
  });
});

describe("plan", () => {
  it("reads the plan the API sends", () => {
    expect(parsePlan({ variant: "small_steps", start: { h: 1.5 }, pace: "slow", steps_on: true, reason: "Your answers on this are mixed." })).toEqual({
      variant: "small_steps", overrides: { h: 1.5 }, pace: 0.5, steps_on: true, reason: "Your answers on this are mixed.",
    });
    expect(parsePlan({ variant: "short", start: null, pace: "fast", steps_on: false, reason: "" })).toMatchObject({ overrides: null, pace: 1.5, steps_on: false });
  });
  it("trusts nothing else", () => {
    expect(parsePlan({ variant: "<x>", start: [1], pace: 5, steps_on: "yes", reason: 5 })).toEqual(DEFAULT_PLAN);
    expect(parsePlan(null)).toEqual(DEFAULT_PLAN);
    expect(parsePlan({ pace: "normal" }).pace).toBe(1);
    expect(parsePlan({ pace: "constructor" }).pace).toBe(1);
  });
  it("merges a starting case over the block's own parameters", () => {
    expect(mergeParams({ function: "x2", x: 1, h: 0.5 }, { h: 1.5 })).toEqual({ function: "x2", x: 1, h: 1.5 });
    expect(mergeParams({ a: 1 }, null)).toEqual({ a: 1 });
    expect(mergeParams("not an object", { h: 1 })).toBe("not an object");
  });
});
