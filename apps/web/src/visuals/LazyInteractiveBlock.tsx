"use client";
// The lesson reader imports only this file. The block renderer and every widget load on demand, so none of
// it is in the lesson's first bundle.
import dynamic from "next/dynamic";
import { useMemo } from "react";
import { api, type S } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";
import type { InteractiveBlockData } from "./types";

const Block = dynamic(() => import("./InteractiveBlock"), {
  ssr: false,
  loading: () => (
    <p role="status" className="min-h-40 font-body text-sm text-muted">
      Loading the interactive…
    </p>
  ),
});

/** A lesson block as GET /concepts/{id}/lesson returns it: the caption as body, and the widget payload. */
export type LessonInteractive = { id: string; body: string; interactive?: unknown };

const isText = (v: unknown): v is string => typeof v === "string";

/** Shapes the API payload into the block the widget code uses. Anything that does not fit returns null. */
export function toInteractiveBlock(b: LessonInteractive, conceptId?: string): InteractiveBlockData | null {
  const i = b.interactive as Record<string, unknown> | null | undefined;
  if (!i || typeof i !== "object" || !isText(i.widget)) return null;
  const fb = (i.fallback ?? {}) as { steps?: unknown; image_ref?: unknown };
  return {
    id: b.id,
    conceptId,
    kind: "interactive",
    widget: i.widget,
    params: i.params,
    caption: isText(i.caption) ? i.caption : b.body,
    description: isText(i.description) ? i.description : b.body,
    fallback: { steps: Array.isArray(fb.steps) ? fb.steps.filter(isText) : [], image_ref: isText(fb.image_ref) ? fb.image_ref : null },
  };
}

/** From GET /visuals/blocks/{id}, used when the lesson payload has no widget data. */
export const fromVisualBlock = (v: S["InteractiveBlockOut"]): InteractiveBlockData | null =>
  toInteractiveBlock({ id: v.id, body: v.caption, interactive: v }, v.concept_id);

export function LazyInteractiveBlock({ block, conceptId }: { block: LessonInteractive; conceptId?: string }) {
  const inline = useMemo(() => toInteractiveBlock(block, conceptId), [block, conceptId]);
  const fetched = useLoad(() => (inline ? Promise.resolve(null) : api.visualBlock(block.id).then(fromVisualBlock)), [block.id, !inline]);
  const data = inline ?? fetched.data;
  if (!data) return <p className="font-body text-sm text-title">{block.body}</p>;
  return <Block block={data} />;
}
