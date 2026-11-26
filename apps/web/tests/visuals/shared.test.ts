import { describe, expect, it } from "vitest";
import { Counter } from "@/visuals/report";
import { applyDrag, applyKey, INITIAL_ROTATION, isFullTurn, KEY_STEP_DEG } from "@/visuals/shared/rotate3d";
import { parsePlan, DEFAULT_PLAN } from "@/visuals/plan";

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
  it("accepts a plan from the API and clamps what it cannot trust", () => {
    expect(parsePlan({ variant: "expose", start: 2, pace: 0.5, steps_on: true, reason: "You hold a wrong belief here." })).toEqual({
      variant: "expose", start: 2, pace: 0.5, steps_on: true, reason: "You hold a wrong belief here.",
    });
    expect(parsePlan({ variant: "x", start: -4, pace: 99, steps_on: "yes", reason: 5 })).toEqual({ ...DEFAULT_PLAN, variant: "x", pace: 2 });
    expect(parsePlan(null)).toEqual(DEFAULT_PLAN);
    expect(parsePlan({ pace: 0 }).pace).toBe(0.25);
  });
});
