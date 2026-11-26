"use client";

import { useEffect, useRef, useState } from "react";
import { api, sendEvent, type S } from "@/src/lib/api";
import { pieces, tex } from "@/src/lib/math";
import { withOffline } from "@/src/lib/offline";
import { useLoad } from "@/src/lib/useLoad";
import { ReportSheet } from "./ReportSheet";
import { ErrorBox, Loading, MainButton, Muted, Screen, SourceLabel } from "./ui";

type Lesson = S["Lesson"] & { offlineCopyAt?: number };
type Concept = S["content_topic__router__ConceptDetail"] & { offlineCopyAt?: number };

/** Lesson reader: GET /concepts/{id} and GET /concepts/{id}/lesson. Approved blocks only (the API returns nothing else). */
export function LessonReader({ conceptId }: { conceptId: string }) {
  const concept = useLoad<Concept>(() => withOffline(`concept.${conceptId}`, () => api.concept(conceptId)), [conceptId]);
  const lesson = useLoad<Lesson>(() => withOffline(`lesson.${conceptId}`, () => api.lesson(conceptId)), [conceptId]);
  const [report, setReport] = useState(false);
  const blocks = lesson.data?.blocks ?? [];
  useBlockOpenedEvents(conceptId, blocks);

  return (
    <Screen
      title={concept.data?.name || "Lesson"}
      back="/learn"
      footer={blocks.length ? <MainButton onClick={() => setReport(true)}>Report a problem</MainButton> : undefined}
    >
      {(lesson.data?.offlineCopyAt || concept.data?.offlineCopyAt) && (
        <p role="status" className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">
          {"You're offline."} Showing the copy saved on {new Date(lesson.data?.offlineCopyAt || concept.data!.offlineCopyAt!).toLocaleString()}.
        </p>
      )}
      {lesson.loading && <Loading />}
      {lesson.error && <ErrorBox error={lesson.error} retry={lesson.reload} />}
      {concept.data && concept.data.prerequisites.length > 0 && (
        <p className="mb-3 font-body text-xs text-muted">Builds on: {concept.data.prerequisites.map((p) => p.name).join(", ")}</p>
      )}
      {lesson.data && (
        <article className="flex flex-col gap-4 select-none [-webkit-touch-callout:none]">
          {lesson.data.reviewed_by_person && <div><SourceLabel label="Reviewed by a person" /></div>}
          {blocks.length === 0 && <Muted>This lesson has no approved blocks yet.</Muted>}
          {blocks.map((b) => (
            <Block key={b.id} block={b} />
          ))}
        </article>
      )}
      {report && (
        <ReportSheet
          target={{ type: "lesson_block", label: concept.data?.name || "this lesson" }}
          choices={blocks.map((b) => ({ id: b.id, label: `Block ${b.position}: ${b.body.slice(0, 40)}…` }))}
          onClose={() => setReport(false)}
        />
      )}
    </Screen>
  );
}

export function Block({ block, children }: { block: S["BlockOut"]; children?: React.ReactNode }) {
  if (block.kind === "formula")
    return (
      <div data-block={block.id} data-kind="formula" className="overflow-x-auto rounded-2xl bg-page px-3 py-2 text-center">
        <span data-f="0" data-s="0" data-e={Array.from(block.body).length} dangerouslySetInnerHTML={{ __html: tex(block.body, true) }} />
        {children}
      </div>
    );
  if (block.kind === "diagram")
    return (
      <figure data-block={block.id} className="rounded-2xl border-2 border-chip p-3">
        <figcaption className="font-body text-sm text-muted">{block.body || block.diagram_ref}</figcaption>
      </figure>
    );
  const ps = pieces(block.body);
  return (
    <p data-block={block.id} data-kind={block.kind} className="font-serif text-[16px] leading-[1.75] text-title [overflow-wrap:anywhere]">
      {ps.map((p, i) =>
        p.type === "space" ? (
          <span key={i}>{p.text}</span>
        ) : p.type === "formula" ? (
          <span key={i} data-piece={i} data-f={p.index} data-s={p.start} data-e={p.end} dangerouslySetInnerHTML={{ __html: tex(p.tex) }} />
        ) : (
          <span key={i} data-piece={i} data-w data-s={p.start} data-e={p.end}>{p.text}</span>
        ),
      )}
      {children}
    </p>
  );
}

/** lesson_block_opened, once per block, when at least half of it has been on screen. */
function useBlockOpenedEvents(conceptId: string, blocks: S["BlockOut"][]) {
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!blocks.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const id = (e.target as HTMLElement).dataset.block!;
          if (e.isIntersecting && !seen.current.has(id)) {
            seen.current.add(id);
            sendEvent({ type: "lesson_block_opened", concept_id: conceptId, details: { block_id: id } });
          }
        }),
      { threshold: 0.5 },
    );
    document.querySelectorAll("[data-block]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [conceptId, blocks]);
}
