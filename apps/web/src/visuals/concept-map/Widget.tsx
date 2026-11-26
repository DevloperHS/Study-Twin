"use client";
import Link from "next/link";
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Shell } from "../shell";
import type { Action } from "../report";
import type { WidgetProps } from "../types";
import { Btn, Row } from "../ui";
import { loadConceptMap } from "./data";
import { layersOf, layoutGraph, moveFocus, STATE_LABEL, whyThis, type Dir, type MapData, type MapNode } from "./graph";

// Loaded only when the student taps "3D view".
const Viewer3D = lazy(() => import("../shared/Viewer3D").then((m) => ({ default: m.Viewer3D })));

export type ConceptMapParams = { chapter?: string; subject?: string };

const NW = 144;
const NH = 64;
const PAD = 24;
const clampK = (k: number) => Math.min(4, Math.max(0.4, k));

function wrap(name: string): string[] {
  const words = name.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > 16 && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) return [lines[0], lines[1].slice(0, 15) + "…"];
  return lines;
}

const label = (n: MapNode) => `${STATE_LABEL[n.state]}${n.carried_forward ? " · carried forward" : ""}`;
/** The accessible name is exactly the text drawn on the node, so what is read out matches what is seen. */
const aria = (n: MapNode) => `${wrap(n.name).join(" ")} ${label(n)}`;

export default function ConceptMapWidget({ params, description, onInteract, data: given }: WidgetProps<ConceptMapParams>) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const q = useQuery({
    queryKey: ["concept-map", params.chapter ?? "", params.subject ?? ""],
    queryFn: () => loadConceptMap(params),
    enabled: !given && Boolean(params.chapter || params.subject),
  });
  const data = (given as MapData | undefined) ?? q.data;
  const [view, setView] = useState<"map" | "list" | "3d">("map");
  const [selected, setSelected] = useState<string | null>(null);
  const [why, setWhy] = useState(false);

  if (!data) {
    return (
      <Shell title="Concept map" description={description}>
        <p role={q.isError ? "alert" : "status"} className="my-2 text-sm">
          {!params.chapter && !params.subject ? "This map has no chapter or subject to show." : q.isError ? "The map could not be loaded. Check your connection and try again." : "Loading the map…"}
        </p>
      </Shell>
    );
  }
  const node = data.nodes.find((n) => n.id === selected) ?? null;
  const pick = (id: string) => {
    setSelected(id);
    setWhy(false);
    onInteract("changed_param");
  };

  return (
    <Shell title="Concept map" description={description}>
      <Row>
        <Btn testId="view-map" pressed={view === "map"} onClick={() => setView("map")}>Map</Btn>
        <Btn testId="view-list" pressed={view === "list"} onClick={() => setView("list")}>List</Btn>
        <Btn testId="view-3d" pressed={view === "3d"} onClick={() => setView("3d")}>3D view</Btn>
      </Row>
      {view === "map" ? <Map2D data={data} uid={uid} selected={selected} onPick={pick} onInteract={onInteract} /> : null}
      {view === "3d" ? <Map3D data={data} selected={selected} onPick={pick} onInteract={onInteract} onFail={() => setView("list")} /> : null}
      {view !== "map" ? <ConceptList data={data} selected={selected} onPick={pick} /> : null}
      <div aria-live="polite" data-testid="node-detail" className="mt-2 min-h-11">
        {node ? (
          <div className="rounded-lg border border-black p-3">
            <p className="m-0 font-semibold">{node.name}</p>
            <p className="m-0 text-sm">
              {STATE_LABEL[node.state]}
              {node.carried_forward ? ", carried forward from an earlier chapter" : ""}
              {node.evidence_count > 0 ? `. Based on ${node.evidence_count} answer${node.evidence_count === 1 ? "" : "s"}.` : ". No answers yet."}
            </p>
            <Row>
              <Link href={`/lesson?c=${node.id}`} prefetch={false} className="inline-flex min-h-11 items-center rounded-lg border border-black px-3 text-sm font-medium">
                Open overview
              </Link>
              <Btn pressed={why} onClick={() => setWhy((w) => !w)}>Why this?</Btn>
              <Btn onClick={() => setSelected(null)}>Close</Btn>
            </Row>
            {why ? <p className="m-0 text-sm" data-testid="node-why">{whyThis(node, data)}</p> : null}
          </div>
        ) : (
          <p className="m-0 text-sm text-muted">Tap a concept to see its state and where it leads.</p>
        )}
      </div>
    </Shell>
  );
}

function ConceptList({ data, selected, onPick }: { data: MapData; selected: string | null; onPick: (id: string) => void }) {
  const layer = useMemo(() => layersOf(data), [data]);
  const sorted = [...data.nodes].sort((a, b) => layer[a.id] - layer[b.id] || a.name.localeCompare(b.name));
  const name = (id: string) => data.nodes.find((n) => n.id === id)?.name ?? "";
  return (
    <ul data-testid="concept-list" aria-label="Concepts as a list" className="m-0 my-2 list-none p-0">
      {sorted.map((n) => {
        const needs = data.edges.filter((e) => e.to === n.id).map((e) => name(e.from));
        return (
          <li key={n.id} className="border-t border-line py-1 text-sm">
            <button type="button" onClick={() => onPick(n.id)} aria-pressed={selected === n.id} className="min-h-11 min-w-11 bg-white p-0 text-left font-semibold underline underline-offset-4">
              {n.name}
            </button>
            <span> — {label(n)}.</span>
            <span className="block text-muted">{needs.length ? `Needs: ${needs.join(", ")}.` : "Starting point."}</span>
          </li>
        );
      })}
    </ul>
  );
}

function Map3D({ data, selected, onPick, onInteract, onFail }: { data: MapData; selected: string | null; onPick: (id: string) => void; onInteract: (a: Action) => void; onFail: () => void }) {
  const items = useMemo(() => {
    const pos = layoutGraph(data);
    const ps = Object.values(pos);
    const cx = ps.reduce((s, p) => s + p.x, 0) / Math.max(1, ps.length);
    const cy = ps.reduce((s, p) => s + p.y, 0) / Math.max(1, ps.length);
    const tone = { not_seen: "light", shaky: "mid", understood: "mid", solid: "dark" } as const;
    return data.nodes.map((n) => ({ id: n.id, x: pos[n.id].x - cx, y: -(pos[n.id].y - cy), z: pos[n.id].z, r: n.state === "not_seen" ? 22 : 28, tone: tone[n.state] }));
  }, [data]);
  const bonds = useMemo(() => data.edges.map((e) => [e.from, e.to] as [string, string]), [data]);
  return (
    <Suspense fallback={<p role="status" className="text-sm">Loading the 3D view…</p>}>
      <Viewer3D items={items} bonds={bonds} ariaLabel="Concept map in 3D. Use the arrow keys to turn it. The same concepts are listed below." selected={selected} onPick={onPick} onInteract={onInteract} onFail={onFail} />
    </Suspense>
  );
}

function Map2D({ data, uid, selected, onPick, onInteract }: { data: MapData; uid: string; selected: string | null; onPick: (id: string) => void; onInteract: (a: Action) => void }) {
  const pos = useMemo(() => layoutGraph(data), [data]);
  const box = useMemo(() => {
    const ps = Object.values(pos);
    const minX = Math.min(...ps.map((p) => p.x)) - NW / 2;
    const maxX = Math.max(...ps.map((p) => p.x)) + NW / 2;
    const minY = Math.min(...ps.map((p) => p.y)) - NH / 2;
    const maxY = Math.max(...ps.map((p) => p.y)) + NH / 2;
    return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
  }, [pos]);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 320, h: 360 });
  // Never smaller than 0.72, so a node is at least 44 px tall on screen: a bigger map is panned rather than shrunk.
  const base = Math.max(0.72, Math.min(1.2, (size.w - PAD * 2) / box.w, (size.h - PAD * 2) / box.h));
  const [view, setView] = useState({ cx: box.cx, cy: box.cy, k: 1 });
  const [focus, setFocus] = useState<string>(() => data.nodes[0]?.id ?? "");
  const s = base * view.k;
  const vb = `${view.cx - size.w / (2 * s)} ${view.cy - size.h / (2 * s)} ${size.w / s} ${size.h / s}`;

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 320, h: el.clientHeight || 360 }));
    ro.observe(el);
    setSize({ w: el.clientWidth || 320, h: el.clientHeight || 360 });
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => ({ ...v, k: clampK(v.k * Math.exp(-e.deltaY * 0.002)) }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  const pts = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: number; pinch: number; k: number; captured: boolean }>({ moved: 0, pinch: 0, k: 1, captured: false });
  const dist = () => {
    const [a, b] = [...pts.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  };
  const capture = (e: React.PointerEvent) => {
    if (gesture.current.captured) return;
    gesture.current.captured = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* not a capturable pointer: the gesture still works through bubbling */
    }
  };

  const nodeKey = (id: string) => (e: React.KeyboardEvent) => {
    const dir: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    if (dir[e.key]) {
      e.preventDefault();
      const next = moveFocus(pos, id, dir[e.key]);
      if (next) {
        setFocus(next);
        svg.current?.querySelector<SVGGElement>(`[data-id="${next}"]`)?.focus();
        const p = pos[next];
        const halfW = size.w / (2 * s) - NW / 2;
        const halfH = size.h / (2 * s) - NH / 2;
        if (Math.abs(p.x - view.cx) > halfW || Math.abs(p.y - view.cy) > halfH) setView((v) => ({ ...v, cx: p.x, cy: p.y }));
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPick(id);
    }
  };

  return (
    <div>
      <Row>
        <Btn onClick={() => { setView((v) => ({ ...v, k: clampK(v.k * 1.25) })); onInteract("changed_param"); }}>Zoom in</Btn>
        <Btn onClick={() => { setView((v) => ({ ...v, k: clampK(v.k / 1.25) })); onInteract("changed_param"); }}>Zoom out</Btn>
        <Btn onClick={() => { setView({ cx: box.cx, cy: box.cy, k: 1 }); onInteract("reset"); }}>Reset view</Btn>
      </Row>
      <svg
        ref={svg}
        data-testid="map-svg"
        data-cx={view.cx.toFixed(2)}
        data-cy={view.cy.toFixed(2)}
        data-zoom={view.k.toFixed(3)}
        viewBox={vb}
        role="group"
        aria-label="Concept map. Drag to move, pinch or use the zoom buttons to zoom. Arrow keys move between concepts, Enter opens one."
        className="block h-[22rem] w-full touch-none select-none rounded-lg border border-line bg-white"
        onPointerDown={(e) => {
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = gesture.current;
          if (pts.current.size === 1) Object.assign(g, { moved: 0, captured: false });
          if (pts.current.size === 2) Object.assign(g, { pinch: dist(), k: view.k });
        }}
        onPointerMove={(e) => {
          const prev = pts.current.get(e.pointerId);
          if (!prev) return;
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const g = gesture.current;
          if (pts.current.size >= 2) {
            capture(e);
            const k = clampK(g.k * (dist() / g.pinch));
            setView((v) => ({ ...v, k }));
          } else {
            const dx = e.clientX - prev.x;
            const dy = e.clientY - prev.y;
            g.moved += Math.abs(dx) + Math.abs(dy);
            if (g.moved > 6) {
              capture(e);
              setView((v) => ({ ...v, cx: v.cx - dx / (base * v.k), cy: v.cy - dy / (base * v.k) }));
            }
          }
        }}
        onPointerUp={(e) => {
          if (gesture.current.moved > 6 || pts.current.size >= 2) onInteract("changed_param");
          pts.current.delete(e.pointerId);
          gesture.current.k = view.k;
        }}
        onPointerCancel={(e) => pts.current.delete(e.pointerId)}
      >
        <defs>
          <pattern id={`${uid}hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="7" height="7" fill="#fff" />
            <line x1="0" y1="0" x2="0" y2="7" stroke="#000" strokeWidth="3" />
          </pattern>
          <pattern id={`${uid}dots`} width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill="#fff" />
            <circle cx="4" cy="4" r="2" fill="#000" />
          </pattern>
          <marker id={`${uid}arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="#555" />
          </marker>
        </defs>
        {data.edges.map((e) => {
          const a = pos[e.from];
          const b = pos[e.to];
          if (!a || !b) return null;
          const y1 = a.y + NH / 2;
          const y2 = b.y - NH / 2;
          const m = (y1 + y2) / 2;
          return <path key={`${e.from}-${e.to}`} d={`M${a.x} ${y1} C${a.x} ${m} ${b.x} ${m} ${b.x} ${y2}`} fill="none" stroke="#555" strokeWidth="1.5" markerEnd={`url(#${uid}arrow)`} />;
        })}
        {data.nodes.map((n) => {
          const p = pos[n.id];
          const frame = n.state === "solid" ? "#000" : n.state === "shaky" ? `url(#${uid}hatch)` : n.state === "understood" ? `url(#${uid}dots)` : "#fff";
          const lines = wrap(n.name);
          return (
            <g
              key={n.id}
              data-testid="map-node"
              data-id={n.id}
              data-state={n.state}
              role="button"
              tabIndex={focus === n.id ? 0 : -1}
              aria-label={aria(n)}
              aria-pressed={selected === n.id}
              transform={`translate(${p.x} ${p.y})`}
              onClick={() => { setFocus(n.id); onPick(n.id); }}
              onFocus={() => setFocus(n.id)}
              onKeyDown={nodeKey(n.id)}
              className="cursor-pointer"
            >
              {n.carried_forward ? <rect x={-NW / 2 - 5} y={-NH / 2 - 5} width={NW + 10} height={NH + 10} rx={13} fill="none" stroke="#000" strokeWidth="1" /> : null}
              <rect x={-NW / 2} y={-NH / 2} width={NW} height={NH} rx={10} fill={frame} stroke="#000" strokeWidth={selected === n.id ? 4 : 1.5} strokeDasharray={n.state === "not_seen" ? "5 4" : undefined} />
              <rect x={-NW / 2 + 6} y={-NH / 2 + 6} width={NW - 12} height={NH - 12} rx={6} fill="#fff" />
              <text textAnchor="middle" fill="#000">
                {lines.map((l, i) => (
                  <tspan key={i} x={0} y={-NH / 2 + 22 + i * 14 - (lines.length === 1 ? 6 : 0)} fontSize="12.5" fontWeight="600">{l}{" "}</tspan>
                ))}
                <tspan x={0} y={NH / 2 - 10} fontSize="10">{label(n)}</tspan>
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
