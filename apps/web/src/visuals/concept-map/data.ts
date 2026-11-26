"use client";
// The ONE place the concept map gets its data. USE_V1_ROUTE true: GET /api/v1/visuals/concept-map. False: the older routes
// GET /graph/{chapter_id} and GET /learner/map, merged here (needs a chapter id).
import { apiFetch } from "@/lib/api";
import { mergeGraphAndMap, STATE_ORDER, type MapData, type MapState } from "./graph";

const USE_V1_ROUTE = true;

export type MapScope = { chapter?: string; subject?: string };

export async function loadConceptMap({ chapter, subject }: MapScope): Promise<MapData> {
  if (USE_V1_ROUTE) {
    const q = new URLSearchParams();
    if (chapter) q.set("chapter_id", chapter);
    if (subject) q.set("subject", subject);
    return cleanMap(await apiFetch<MapData>(`/api/v1/visuals/concept-map?${q}`));
  }
  const chapterId = chapter ?? "";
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
