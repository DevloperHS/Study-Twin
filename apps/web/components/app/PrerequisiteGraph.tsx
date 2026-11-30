"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import type { S } from "@/src/lib/api";
import { Muted } from "./ui";

/**
 * Prerequisite graph as layers: basics at the top, each concept one row below its deepest prerequisite.
 * Lines run from a prerequisite (above) to the concept that needs it (below). Concepts from other chapters are grey.
 */
export function layers(graph: S["Graph"]): S["GraphConcept"][][] {
  const needs = new Map<string, string[]>();
  graph.edges.forEach((e) => needs.set(e.concept_id, [...(needs.get(e.concept_id) || []), e.prerequisite_id]));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  function d(id: string): number {
    if (depth.has(id)) return depth.get(id)!;
    if (visiting.has(id)) return 0; // a cycle would be a content bug; do not loop
    visiting.add(id);
    const v = Math.max(-1, ...(needs.get(id) || []).map(d)) + 1;
    visiting.delete(id);
    depth.set(id, v);
    return v;
  }
  graph.concepts.forEach((c) => d(c.id));
  const rows: S["GraphConcept"][][] = [];
  graph.concepts.forEach((c) => (rows[depth.get(c.id)!] ||= []).push(c));
  return rows.filter(Boolean);
}

export function PrerequisiteGraph({ graph, chapterId }: { graph: S["Graph"]; chapterId: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ x1: number; y1: number; x2: number; y2: number }[]>([]);
  const rows = layers(graph);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    function measure() {
      const base = el!.getBoundingClientRect();
      const at = (id: string) => el!.querySelector<HTMLElement>(`[data-node="${id}"]`)?.getBoundingClientRect();
      setLines(
        graph.edges.flatMap((e) => {
          const a = at(e.prerequisite_id), b = at(e.concept_id);
          if (!a || !b) return [];
          return [{ x1: a.left + a.width / 2 - base.left, y1: a.bottom - base.top, x2: b.left + b.width / 2 - base.left, y2: b.top - base.top }];
        }),
      );
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [graph]);
  if (!graph.concepts.length) return <Muted>No concepts yet.</Muted>;
  return (
    <div ref={box} className="relative" aria-label="Prerequisite map" role="group">
      <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="#0B685F" />
          </marker>
        </defs>
        {lines.map((l, i) => (
          <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#0B685F" strokeWidth="1.6" markerEnd="url(#arr)" />
        ))}
      </svg>
      <div className="relative flex flex-col gap-8">
        {rows.map((row, i) => (
          <div key={i} className="flex flex-wrap justify-center gap-2">
            {row.map((c) => (
              <Link
                key={c.id}
                data-node={c.id}
                href={`/learn/concept/${c.id}`}
                className={`press flex min-h-11 max-w-[200px] items-center rounded-2xl border-2 px-3 py-2 text-center font-display text-[13px] leading-4 font-medium ${
                  c.chapter_id === chapterId ? "border-brand bg-white text-title" : "border-chip bg-chip text-chip-label"
                }`}
              >
                {c.name}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-3 font-body text-xs text-muted">Arrows point from what you need first to what builds on it. Grey: from another chapter.</p>
    </div>
  );
}
