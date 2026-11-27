import { describe, expect, it } from "vitest";
import { toInteractiveBlock } from "@/src/visuals/LazyInteractiveBlock";

// The payload the lesson route returns for a block of kind interactive (docs/specs/visuals.md, section 3).
const lessonBlock = {
  id: "5b1c7a52-8a6e-4c37-9f55-0d3f6b1a2c10",
  position: 3,
  kind: "interactive",
  body: "Slide h towards zero and watch the secant become the tangent.",
  formula_terms: [],
  interactive: {
    widget: "maths.tangent-explorer",
    params: { function: "x2", x: 1.0, h: 0.5 },
    caption: "Slide h towards zero and watch the secant become the tangent.",
    description: "A curve with a straight line through two points.",
    fallback: { steps: ["Draw the curve.", "Join two points on it."], image_ref: "fallbacks/tangent.svg" },
  },
};

describe("lesson block to interactive block", () => {
  it("keeps the block id (the plan route is asked with it) and the content", () => {
    const b = toInteractiveBlock(lessonBlock)!;
    expect(b.id).toBe(lessonBlock.id);
    expect(b.widget).toBe("maths.tangent-explorer");
    expect(b.params).toEqual({ function: "x2", x: 1, h: 0.5 });
    expect(b.fallback.steps).toEqual(["Draw the curve.", "Join two points on it."]);
    expect(b.caption).toBe(lessonBlock.interactive.caption);
  });
  it("returns null when there is no usable payload, so the reader shows the caption only", () => {
    expect(toInteractiveBlock({ ...lessonBlock, interactive: null })).toBeNull();
    expect(toInteractiveBlock({ ...lessonBlock, interactive: { params: {} } })).toBeNull();
    expect(toInteractiveBlock({ id: "x", body: "b" })).toBeNull();
  });
  it("drops steps that are not text", () => {
    const b = toInteractiveBlock({ ...lessonBlock, interactive: { ...lessonBlock.interactive, fallback: { steps: ["a", 3, null, "b"] } } })!;
    expect(b.fallback.steps).toEqual(["a", "b"]);
  });
});
