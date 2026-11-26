"use client";
// The ONE place the concept map gets its data. Switch USE_V1_ROUTE to true when GET /api/v1/visuals/concept-map exists on main.
import { apiFetch } from "@/lib/api";
import { mergeGraphAndMap, STATE_ORDER, type MapData, type MapState } from "./graph";

const USE_V1_ROUTE = false;

export async function loadConceptMap(chapterId: string, subject: string): Promise<MapData> {
  if (USE_V1_ROUTE) {
    const raw = await apiFetch<MapData>(`/api/v1/visuals/concept-map?chapter_id=${encodeURIComponent(chapterId)}&subject=${encodeURIComponent(subject)}`);
    return cleanMap(raw);
  }
  const [graph, map] = await Promise.all([
    apiFetch<Parameters<typeof mergeGraphAndMap>[0]>(`/api/v1/graph/${encodeURIComponent(chapterId)}`),
    apiFetch<Parameters<typeof mergeGraphAndMap>[1]>(`/api/v1/learner/map?chapter_id=${encodeURIComponent(chapterId)}`),
  ]);
  return mergeGraphAndMap(graph, map);
}

/** Anything from the network is shaped here, so a bad row never reaches the drawing code. */
export function cleanMap(raw: MapData): MapData {
  const nodes = (raw?.nodes ?? []).slice(0, 60).map((n) => ({
    id: String(n.id),
    name: String(n.name).slice(0, 80),
    chapter: String(n.chapter ?? "").slice(0, 80),
    state: (STATE_ORDER as string[]).includes(n.state) ? (n.state as MapState) : "not_seen",
    carried_forward: n.carried_forward === true,
    evidence_count: Number.isFinite(n.evidence_count) ? Math.max(0, Math.floor(n.evidence_count)) : 0,
  }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (raw?.edges ?? []).filter((e) => ids.has(e.from) && ids.has(e.to));
  return { nodes, edges };
}
