"use client";
import { useEffect, useRef } from "react";
import { Katex } from "@/components/Katex";
import { ReportProblem } from "@/components/ReportProblem";
import { recordSignal } from "@/lib/events";
import { LazyInteractiveBlock } from "@/visuals/LazyInteractiveBlock";
import type { InteractiveBlockData } from "@/visuals/types";
import type { LessonBlock } from "@/lib/queries";
import { tokenize, type Token } from "@/lib/selection";

export type Target = { block: LessonBlock; token: Token };

type Props = { block: LessonBlock; conceptId: string; index: number; onSelect: (t: Target) => void };

const explainBtn =
  "inline-flex min-h-11 items-center rounded-lg border border-line bg-white px-3 text-sm font-medium";

function Lines({ block, onSelect }: { block: LessonBlock; onSelect: (t: Target) => void }) {
  const tokens = tokenize(block.body);
  let offset = 0;
  const lines = block.body.split("\n").map((text, i) => {
    const start = offset;
    offset += text.length + 1;
    return { text, start, i };
  });
  return (
    <>
      <p className="m-0 whitespace-pre-line leading-[1.9]" data-testid="block-text">
        {tokens.map((t) => {
          if (t.kind === "formula") {
            return (
              <button
                key={t.start}
                type="button"
                data-testid="formula-token"
                onClick={() => onSelect({ block, token: t })}
                className="mx-0.5 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-transparent px-1 align-middle"
              >
                <Katex latex={t.latex ?? ""} />
                <span className="sr-only"> (tap to explain)</span>
              </button>
            );
          }
          if (t.kind === "word") {
            return (
              <span key={t.start} className="tap-word" data-testid="word-token" onClick={() => onSelect({ block, token: t })}>
                {t.text}
              </span>
            );
          }
          return t.text;
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {lines.map((l) => (
          <button
            key={l.i}
            type="button"
            data-testid="explain-line"
            className={explainBtn}
            onClick={() => onSelect({ block, token: { kind: "word", text: "", start: l.start, end: l.start } })}
          >
            {lines.length === 1 ? "Explain this line" : `Explain line ${l.i + 1}`}
          </button>
        ))}
      </div>
    </>
  );
}

export function BlockCard({ block, conceptId, index, onSelect }: Props) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          recordSignal({ type: "lesson_block_opened", concept_id: conceptId, details: { position: block.position } });
          obs.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [block.id, block.position, conceptId]);

  return (
    <article
      ref={ref}
      tabIndex={-1}
      id={`block-${block.id}`}
      aria-label={`Lesson step ${index + 1}`}
      className="border-t border-line py-6"
      data-testid="lesson-block"
      data-block-id={block.id}
    >
      {block.kind === "text" ? (
        <Lines block={block} onSelect={onSelect} />
      ) : block.kind === "formula" ? (
        <button
          type="button"
          data-testid="formula-token"
          onClick={() => onSelect({ block, token: { kind: "formula", text: block.body, start: 0, end: block.body.length, latex: block.body, termId: "f0" } })}
          className="block min-h-11 w-full overflow-x-auto bg-transparent py-2 text-center"
        >
          <Katex latex={block.body} display />
          <span className="sr-only"> (tap to explain)</span>
        </button>
      ) : block.kind === "interactive" ? (
        <LazyInteractiveBlock block={block as unknown as InteractiveBlockData} />
      ) : (
        <figure className="m-0">
          <div className="flex min-h-24 items-center justify-center rounded-lg border border-line p-4 text-sm text-muted">
            Diagram: {block.diagram_ref}
          </div>
          <figcaption className="mt-2">{block.body}</figcaption>
        </figure>
      )}
      <div className="mt-1">
        <ReportProblem targetType="lesson_block" targetId={block.id} />
      </div>
    </article>
  );
}
