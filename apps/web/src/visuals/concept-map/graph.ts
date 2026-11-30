// Pure logic of the concept map: data shape, cleaning of the API answer, layout, keyboard focus.

export type MapState = "not_seen" | "shaky" | "understood" | "solid";
export const STATE_LABEL: Record<MapState, string> = { not_seen: "Not seen", shaky: "Shaky", understood: "Understood", solid: "Solid" };
export const STATE_ORDER: MapState[] = ["not_seen", "shaky", "understood", "solid"];

export type MapNode = { id: string; name: string; chapter: string; state: MapState; carried_forward: boolean; evidence_count: number };
/** from is the prerequisite, to is the concept that needs it. */
export type MapEdge = { from: string; to: string };
export type MapData = { nodes: MapNode[]; edges: MapEdge[] };
export type Point = { x: number; y: number; z: number };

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

export const ROW_GAP = 110;
export const COL_GAP = 160;

/**
 * Layered layout, the same every time for the same data: one row per layer (basics on top), concepts in a row
 * sorted by name and centred on x = 0. No physics simulation is needed for the small maps a chapter has.
 */
export function layoutGraph(data: MapData): Record<string, Point> {
  const layer = layersOf(data);
  const rows = new Map<number, MapNode[]>();
  for (const n of data.nodes) rows.set(layer[n.id], [...(rows.get(layer[n.id]) ?? []), n]);
  const out: Record<string, Point> = {};
  for (const [l, row] of rows) {
    row.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    row.forEach((n, i) => (out[n.id] = { x: (i - (row.length - 1) / 2) * COL_GAP, y: l * ROW_GAP, z: 0 }));
  }
  return out;
}

/** Anything from the network is shaped here, so a bad row never reaches the drawing code. */
export function cleanMap(raw: { nodes?: unknown[]; edges?: unknown[] } | null | undefined): MapData {
  const obj = (v: unknown) => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
  const nodes: MapNode[] = (raw?.nodes ?? []).slice(0, 60).map((x) => {
    const n = obj(x);
    const count = Number(n.evidence_count);
    return {
      id: String(n.id ?? ""),
      name: String(n.name ?? "").slice(0, 80),
      chapter: String(n.chapter ?? "").slice(0, 80),
      state: (STATE_ORDER as string[]).includes(String(n.state)) ? (n.state as MapState) : "not_seen",
      carried_forward: n.carried_forward === true,
      evidence_count: Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0,
    };
  }).filter((n) => n.id);
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (raw?.edges ?? []).map(obj).map((e) => ({ from: String(e.from ?? ""), to: String(e.to ?? "") })).filter((e) => ids.has(e.from) && ids.has(e.to));
  return { nodes, edges };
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
