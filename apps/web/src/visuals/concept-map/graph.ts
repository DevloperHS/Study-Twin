// Pure logic of the concept map: data shape, merge of the two existing routes, layout (computed once), keyboard focus.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";

export type MapState = "not_seen" | "shaky" | "understood" | "solid";
export const STATE_LABEL: Record<MapState, string> = { not_seen: "Not seen", shaky: "Shaky", understood: "Understood", solid: "Solid" };
export const STATE_ORDER: MapState[] = ["not_seen", "shaky", "understood", "solid"];

export type MapNode = { id: string; name: string; chapter: string; state: MapState; carried_forward: boolean; evidence_count: number };
/** from is the prerequisite, to is the concept that needs it. */
export type MapEdge = { from: string; to: string };
export type MapData = { nodes: MapNode[]; edges: MapEdge[] };
export type Point = { x: number; y: number; z: number };

type GraphRoute = { concepts: { id: string; name: string; chapter_id: string }[]; edges: { concept_id: string; prerequisite_id: string }[] };
type MapRoute = { concepts: { concept_id: string; name: string; chapter: string; state: MapState; carried_forward: boolean; evidence_count: number }[] };

/** Merge GET /graph/{chapter_id} (shape) with GET /learner/map (state). A concept with no learner record is Not seen. */
export function mergeGraphAndMap(graph: GraphRoute, map: MapRoute): MapData {
  const byId = new Map(map.concepts.map((c) => [c.concept_id, c]));
  return {
    nodes: graph.concepts.map((c) => {
      const m = byId.get(c.id);
      return {
        id: c.id,
        name: c.name,
        chapter: m?.chapter ?? "",
        state: m?.state ?? "not_seen",
        carried_forward: m?.carried_forward ?? false,
        evidence_count: m?.evidence_count ?? 0,
      };
    }),
    edges: graph.edges.map((e) => ({ from: e.prerequisite_id, to: e.concept_id })),
  };
}

/** Layer 0 has no prerequisites. A cycle (bad data) is cut so the loop always ends. */
export function layersOf(data: MapData): Record<string, number> {
  const layer: Record<string, number> = {};
  const needs = new Map<string, string[]>();
  for (const n of data.nodes) needs.set(n.id, []);
  for (const e of data.edges) needs.get(e.to)?.push(e.from);
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    if (id in layer) return layer[id];
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let l = 0;
    for (const p of needs.get(id) ?? []) l = Math.max(l, visit(p) + 1);
    visiting.delete(id);
    layer[id] = l;
    return l;
  };
  for (const n of data.nodes) visit(n.id);
  return layer;
}

export const ROW_GAP = 130;
type Sim = SimulationNodeDatum & { id: string; layer: number };

/** Force layout computed once, in a fixed number of ticks, so the same data always gives the same picture. */
export function layoutGraph(data: MapData): Record<string, Point> {
  const layer = layersOf(data);
  const ordered = [...data.nodes].sort((a, b) => layer[a.id] - layer[b.id] || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const rank: Record<string, number> = {};
  const seen: Record<number, number> = {};
  const nodes: Sim[] = ordered.map((n) => {
    const r = (seen[layer[n.id]] = (seen[layer[n.id]] ?? -1) + 1);
    rank[n.id] = r;
    return { id: n.id, layer: layer[n.id], x: r * 150, y: layer[n.id] * ROW_GAP };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const links: SimulationLinkDatum<Sim>[] = data.edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => ({ source: e.from, target: e.to }));
  const sim = forceSimulation(nodes)
    .force("link", forceLink<Sim, SimulationLinkDatum<Sim>>(links).id((d) => d.id).distance(ROW_GAP).strength(0.15))
    .force("charge", forceManyBody().strength(-260))
    .force("collide", forceCollide(62))
    .force("y", forceY<Sim>((d) => d.layer * ROW_GAP).strength(1))
    .force("x", forceX<Sim>(0).strength(0.02))
    .stop();
  sim.tick(300);
  const out: Record<string, Point> = {};
  for (const n of nodes) out[n.id] = { x: Math.round((n.x ?? 0) * 10) / 10, y: Math.round((n.y ?? 0) * 10) / 10, z: ((rank[n.id] % 3) - 1) * 90 };
  return out;
}

export type Dir = "up" | "down" | "left" | "right";

/** Nearest node in the arrow direction, or null. Used for keyboard movement on the map. */
export function moveFocus(pos: Record<string, Point>, from: string, dir: Dir): string | null {
  const o = pos[from];
  if (!o) return null;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const [id, p] of Object.entries(pos)) {
    if (id === from) continue;
    const dx = p.x - o.x;
    const dy = p.y - o.y;
    const along = dir === "down" ? dy : dir === "up" ? -dy : dir === "right" ? dx : -dx;
    const across = dir === "down" || dir === "up" ? Math.abs(dx) : Math.abs(dy);
    if (along <= 1) continue;
    const score = along + 2 * across;
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/** A plain sentence for "Why this?", written from the graph, never by the AI. */
export function whyThis(node: MapNode, data: MapData): string {
  const name = (id: string) => data.nodes.find((n) => n.id === id)?.name ?? "";
  const before = data.edges.filter((e) => e.to === node.id).map((e) => name(e.from)).filter(Boolean);
  const after = data.edges.filter((e) => e.from === node.id).map((e) => name(e.to)).filter(Boolean);
  const parts: string[] = [];
  parts.push(before.length ? `You need ${before.join(", ")} first.` : "This is a starting point: nothing else is needed first.");
  if (after.length) parts.push(`It leads to ${after.join(", ")}.`);
  return parts.join(" ");
}
