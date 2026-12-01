import { describe, expect, it } from "vitest";
import { cleanMap, layersOf, layoutGraph, moveFocus, STATE_LABEL, whyThis, type MapData } from "@/src/visuals/concept-map/graph";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const D = "00000000-0000-4000-8000-00000000000d";

const data: MapData = {
  nodes: [
    { id: A, name: "Limits", chapter: "Differentiation", state: "solid", carried_forward: false, evidence_count: 6 },
    { id: B, name: "Derivative as slope", chapter: "Differentiation", state: "shaky", carried_forward: true, evidence_count: 2 },
    { id: C, name: "Chain rule", chapter: "Differentiation", state: "not_seen", carried_forward: false, evidence_count: 0 },
    { id: D, name: "Product rule", chapter: "Differentiation", state: "understood", carried_forward: false, evidence_count: 3 },
  ],
  edges: [
    { from: A, to: B },
    { from: B, to: C },
    { from: B, to: D },
  ],
};

describe("concept map data", () => {
  it("cleans the API answer: unknown states become Not seen, edges to missing nodes are dropped", () => {
    const out = cleanMap({
      nodes: [
        { id: A, name: "Limits", chapter: "differentiation", state: "solid", carried_forward: true, evidence_count: 4 },
        { id: B, name: "Slope", chapter: "differentiation", state: "weird", carried_forward: "yes", evidence_count: -3 },
        { name: "no id" },
      ],
      edges: [{ from: A, to: B }, { from: A, to: C }, "bad"],
    });
    expect(out.nodes).toHaveLength(2);
    expect(out.edges).toEqual([{ from: A, to: B }]);
    expect(out.nodes[0]).toMatchObject({ state: "solid", carried_forward: true, evidence_count: 4 });
    expect(out.nodes[1]).toMatchObject({ state: "not_seen", carried_forward: false, evidence_count: 0 });
    expect(cleanMap(null)).toEqual({ nodes: [], edges: [] });
  });

  it("has a plain label for every state", () => {
    expect(STATE_LABEL).toEqual({ not_seen: "Not seen", shaky: "Shaky", understood: "Understood", solid: "Solid" });
  });

  it("puts a concept below all its prerequisites", () => {
    const l = layersOf(data);
    expect(l[A]).toBe(0);
    expect(l[B]).toBe(1);
    expect(l[C]).toBe(2);
    expect(l[D]).toBe(2);
  });

  it("does not loop on a cycle", () => {
    const l = layersOf({ ...data, edges: [...data.edges, { from: C, to: A }] });
    expect(Object.keys(l)).toHaveLength(4);
  });

  it("computes the same layout every time and keeps layers in order", () => {
    const one = layoutGraph(data);
    const two = layoutGraph(data);
    expect(two).toEqual(one);
    expect(one[A].y).toBeLessThan(one[B].y);
    expect(one[B].y).toBeLessThan(one[C].y);
    for (const p of Object.values(one)) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
    }
    // nodes do not sit on top of each other
    const ids = Object.keys(one);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) expect(Math.hypot(one[ids[i]].x - one[ids[j]].x, one[ids[i]].y - one[ids[j]].y)).toBeGreaterThan(40);
  });

  it("moves focus to the nearest node in the arrow direction", () => {
    const pos = layoutGraph(data);
    expect(moveFocus(pos, A, "down")).toBe(B);
    expect(moveFocus(pos, B, "up")).toBe(A);
    expect(moveFocus(pos, A, "up")).toBeNull();
    const sideways = moveFocus(pos, C, "right") ?? moveFocus(pos, C, "left");
    expect(sideways).toBe(D);
  });

  it("explains why a concept is on the map in plain words, from the graph", () => {
    expect(whyThis(data.nodes[2], data)).toContain("Derivative as slope");
    expect(whyThis(data.nodes[0], data)).toMatch(/starting point/i);
  });
});
