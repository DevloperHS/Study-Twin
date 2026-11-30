import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ visualPlan: vi.fn(), visualBlock: vi.fn(), conceptMap: vi.fn(), sendEvent: vi.fn() }));
vi.mock("@/src/lib/api", async (orig) => ({
  ...(await orig<typeof import("@/src/lib/api")>()),
  api: { visualPlan: m.visualPlan, visualBlock: m.visualBlock, conceptMap: m.conceptMap },
  sendEvent: m.sendEvent,
}));

import { checkBlock, InteractiveBlock, planParams } from "@/src/visuals/InteractiveBlock";
import { DEFAULT_PLAN } from "@/src/visuals/plan";
import { WIDGET_LOADERS } from "@/src/visuals/registry";
import { createReporter } from "@/src/visuals/report";
import { SAMPLE_BLOCKS } from "@/src/visuals/samples";
import { WIDGET_IDS } from "@/src/visuals/schemas";
import { project } from "@/src/visuals/shared/project3d";

beforeEach(() => Object.values(m).forEach((f) => f.mockReset()));

describe("widget registry", () => {
  it("has a loader for every widget id, and each loads a component", async () => {
    expect(Object.keys(WIDGET_LOADERS).sort()).toEqual([...WIDGET_IDS].sort());
    for (const id of WIDGET_IDS) expect(typeof (await WIDGET_LOADERS[id]()).default).toBe("function");
  });
  it("every sample block passes its schema", () => {
    for (const id of WIDGET_IDS) expect(checkBlock(SAMPLE_BLOCKS[id])).toBe(id);
  });
  it("refuses an unknown widget and params its schema does not allow", () => {
    expect(checkBlock({ widget: "maths.not-a-widget", params: {} })).toBeNull();
    expect(checkBlock({ widget: "maths.tangent-explorer", params: { function: "x2", x: 1, h: 1, script: "x" } })).toBeNull();
    expect(checkBlock({ widget: "maths.tangent-explorer", params: { function: "x2", x: 9, h: 1 } })).toBeNull();
    expect(checkBlock({ widget: "constructor", params: {} })).toBeNull();
  });
  it("keeps the plan's start case only if it still fits the schema", () => {
    const params = { function: "x2", x: 1, h: 1 };
    expect(planParams("maths.tangent-explorer", params, { ...DEFAULT_PLAN, overrides: { h: 0.5 } }).params).toEqual({ function: "x2", x: 1, h: 0.5 });
    const bad = planParams("maths.tangent-explorer", params, { ...DEFAULT_PLAN, overrides: { h: 50 } });
    expect(bad.params).toEqual(params);
    expect(bad.plan.overrides).toBeNull();
  });
});

describe("interactive block", () => {
  it("asks the API for this student's plan, draws the widget and explains the version", async () => {
    m.visualPlan.mockResolvedValue({ variant: "small_steps", start: { h: 1.5 }, pace: "slow", steps_on: true, reason: "Your answers on this are mixed (based on 3 wrong of 4)." });
    render(<InteractiveBlock block={{ ...SAMPLE_BLOCKS["maths.tangent-explorer"], id: "b1" }} />);
    expect(await screen.findByTestId("widget")).toBeInTheDocument();
    expect(m.visualPlan).toHaveBeenCalledWith("b1");
    expect(screen.getByTestId("h-slider")).toHaveValue("1.5"); // the plan's start case
    expect(screen.getByTestId("steps")).toBeInTheDocument(); // steps on by the plan
    fireEvent.click(screen.getByRole("button", { name: "Why this version?" }));
    expect(screen.getByTestId("plan-reason")).toHaveTextContent("based on 3 wrong of 4");
  });
  it("without a plan (offline or an error) still draws the standard version", async () => {
    m.visualPlan.mockRejectedValue(new Error("offline"));
    render(<InteractiveBlock block={{ ...SAMPLE_BLOCKS["maths.chain-rule-viewer"], id: "b2" }} />);
    expect(await screen.findByTestId("widget")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Why this version?" })).toBeNull();
  });
  it("shows the static steps when the params break the schema, and never asks for a plan", () => {
    const block = { ...SAMPLE_BLOCKS["physics.field-viewer"], params: { charges: [] } };
    render(<InteractiveBlock block={block} />);
    expect(screen.getByTestId("static-fallback")).toHaveTextContent(block.fallback.steps[0]);
    expect(m.visualPlan).not.toHaveBeenCalled();
  });
  it("the concept map widget loads its data from /visuals/concept-map", async () => {
    m.conceptMap.mockResolvedValue({
      nodes: [
        { id: "n1", name: "Limits", chapter: "differentiation", state: "solid", carried_forward: false, evidence_count: 3 },
        { id: "n2", name: "Slope", chapter: "differentiation", state: "shaky", carried_forward: false, evidence_count: 1 },
      ],
      edges: [{ from: "n1", to: "n2" }],
    });
    render(<InteractiveBlock block={SAMPLE_BLOCKS["core.concept-map"]} plan={DEFAULT_PLAN} />);
    expect(await screen.findAllByTestId("map-node")).toHaveLength(2);
    expect(m.conceptMap).toHaveBeenCalledWith({ chapter_id: "differentiation", subject: "maths" });
  });
});

describe("learning signals and 3D drawing", () => {
  it("sums actions into one widget_interacted event per action", () => {
    const send = vi.fn();
    const r = createReporter("maths.tangent-explorer", "b1", "c1", send);
    r.report("changed_param");
    r.report("changed_param");
    r.report("reset");
    r.dispose();
    expect(send.mock.calls.map((c) => c[0])).toEqual([
      { type: "widget_interacted", concept_id: "c1", details: { widget: "maths.tangent-explorer", block_id: "b1", action: "changed_param", count: 2 } },
      { type: "widget_interacted", concept_id: "c1", details: { widget: "maths.tangent-explorer", block_id: "b1", action: "reset", count: 1 } },
    ]);
  });
  it("projects the centre to the middle and turns points with yaw", () => {
    expect(project({ x: 0, y: 0, z: 0 }, { yaw: 0, pitch: 0 }, 1, 150)).toMatchObject({ sx: 150, sy: 150, depth: 0 });
    const right = project({ x: 1, y: 0, z: 0 }, { yaw: 0, pitch: 0 }, 1, 150);
    expect(right.sx).toBeGreaterThan(150);
    const turned = project({ x: 1, y: 0, z: 0 }, { yaw: 90, pitch: 0 }, 1, 150);
    expect(turned.sx).toBeCloseTo(150, 6); // now pointing away from the viewer
    expect(turned.depth).toBeCloseTo(-1, 6);
  });
});
