"use client";
// The lesson reader imports this file. The real block (and every widget) is loaded on demand, so none of it is in the first-screen bundle.
import dynamic from "next/dynamic";
import type { InteractiveBlockData } from "./types";

const Block = dynamic(() => import("./InteractiveBlock"), {
  ssr: false,
  loading: () => <p role="status" className="m-0 min-h-80 text-sm">Loading the interactive…</p>,
});

/** A lesson block as the lesson route returns it: id, the caption as body, and the interactive payload (only for kind interactive). */
export type LessonInteractive = { id: string; body: string; interactive?: unknown };

const isText = (v: unknown): v is string => typeof v === "string";

/** Shapes the payload from the API into the block the widget code uses. Anything that does not fit shows the caption only. */
export function toInteractiveBlock(b: LessonInteractive): InteractiveBlockData | null {
  const i = b.interactive as Record<string, unknown> | null | undefined;
  if (!i || typeof i !== "object" || !isText(i.widget)) return null;
  const fb = (i.fallback ?? {}) as { steps?: unknown };
  const steps = Array.isArray(fb.steps) ? fb.steps.filter(isText) : [];
  return {
    id: b.id,
    kind: "interactive",
    widget: i.widget,
    params: i.params,
    caption: isText(i.caption) ? i.caption : b.body,
    description: isText(i.description) ? i.description : b.body,
    fallback: { steps },
  };
}

export function LazyInteractiveBlock({ block }: { block: LessonInteractive }) {
  const data = toInteractiveBlock(block);
  if (!data) return <p className="m-0">{block.body}</p>;
  return <Block block={data} />;
}
