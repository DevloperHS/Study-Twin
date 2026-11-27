"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { api, sendEvent, type S } from "@/src/lib/api";
import { inlineCheckpoints } from "@/src/lib/assess";
import { lineSpan, pieces, tex, wordSpan, type Piece } from "@/src/lib/math";
import { withOffline } from "@/src/lib/offline";
import { useLoad } from "@/src/lib/useLoad";
import { LazyInteractiveBlock } from "@/src/visuals/LazyInteractiveBlock";
import { ExplainSheet, type Pick } from "./ExplainSheet";
import { InlineCheck } from "./InlineCheck";
import { PencilLayer, type Ink } from "./PencilLayer";
import { Refreshers } from "./Refreshers";
import { ReportSheet } from "./ReportSheet";
import { Chip, ErrorBox, Loading, MainButton, Muted, Screen, SecondaryButton, SourceLabel } from "./ui";

type Lesson = S["Lesson"] & { offlineCopyAt?: number };
type Concept = S["content_topic__router__ConceptDetail"] & { offlineCopyAt?: number };

/** Lesson reader: GET /concepts/{id} and GET /concepts/{id}/lesson. Approved blocks only (the API returns nothing else). */
export function LessonReader({ conceptId }: { conceptId: string }) {
  const concept = useLoad<Concept>(() => withOffline(`concept.${conceptId}`, () => api.concept(conceptId)), [conceptId]);
  const lesson = useLoad<Lesson>(() => withOffline(`lesson.${conceptId}`, () => api.lesson(conceptId)), [conceptId]);
  // The student's question setting decides where quick checks are offered; without it none are.
  const prefs = useLoad(() => api.preferences().catch(() => undefined), []);
  const [report, setReport] = useState(false);
  const [tapped, setTapped] = useState<Tapped | null>(null);
  const [scope, setScope] = useState<Scope>("word");
  const [ask, setAsk] = useState<Pick | null>(null);
  const [pen, setPen] = useState(false);
  const [hint, setHint] = useState<string>();
  const [inkClear, setInkClear] = useState(0);
  const blocks = lesson.data?.blocks ?? [];
  useBlockOpenedEvents(conceptId, blocks);
  const checkpoints = inlineCheckpoints(prefs.data?.question_frequency ?? "off", blocks.length, false);
  const pick = tapped ? toPick(tapped, scope, blocks, conceptId, concept.data?.name) : null;

  function onInk(ink: Ink | null) {
    setTapped(null);
    const r = ink && inkPick(ink, blocks);
    if (!r) {
      setHint("Nothing was circled. Draw a loop around some words, or underline them.");
      setInkClear((n) => n + 1);
      return;
    }
    setHint(r.hint);
    setAsk(r.pick);
  }

  /** Tap only (never long-press): a tap on a word or formula selects it; a tap elsewhere clears. */
  function onTap(e: React.MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-piece],[data-fblock]");
    const blockEl = el?.closest<HTMLElement>("[data-block]");
    if (!el || !blockEl) return setTapped(null);
    const blockId = blockEl.dataset.block!;
    if (el.dataset.fblock !== undefined) {
      setTapped({ blockId, piece: -1 });
      setScope("formula");
      return;
    }
    const k = Number(el.dataset.piece);
    setTapped({ blockId, piece: k });
    setScope(el.dataset.f !== undefined ? "formula" : "word");
  }

  return (
    <Screen
      title={concept.data?.name || "Lesson"}
      back="/learn"
      right={
        blocks.length ? (
          <button
            type="button"
            aria-pressed={pen}
            aria-label="Pen"
            onClick={() => { setPen((v) => !v); setTapped(null); setHint(undefined); setInkClear((n) => n + 1); }}
            className={`relative z-40 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 ${pen ? "border-brand bg-brand text-white" : "border-chip bg-white text-brand"}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16l-1 4zM14 7l3 3" /></svg>
          </button>
        ) : undefined
      }
      footer={
        pick && tapped ? (
          <div className="flex flex-col gap-2">
            <div role="group" aria-label="What to explain" className="flex flex-wrap gap-2">
              {scopesFor(tapped, blocks).map((sc) => (
                <Chip key={sc} on={scope === sc} onClick={() => setScope(sc)}>{SCOPE_LABEL[sc]}</Chip>
              ))}
            </div>
            <div className="flex gap-2">
              <SecondaryButton className="!w-auto shrink-0" onClick={() => setTapped(null)}>Cancel</SecondaryButton>
              <MainButton onClick={() => setAsk(pick)}>Explain</MainButton>
            </div>
          </div>
        ) : blocks.length ? (
          <div className="flex flex-col gap-2">
            <Muted>Tap a word or formula to get it explained.</Muted>
            <SecondaryButton onClick={() => setReport(true)}>Report a problem</SecondaryButton>
          </div>
        ) : undefined
      }
    >
      {(lesson.data?.offlineCopyAt || concept.data?.offlineCopyAt) && (
        <p role="status" className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">
          {"You're offline."} Showing the copy saved on {new Date(lesson.data?.offlineCopyAt || concept.data!.offlineCopyAt!).toLocaleString()}.
        </p>
      )}
      {pen && (
        <p role="status" className="relative z-40 mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">
          Pen is on: draw a loop around words or underline them. Turn the pen off to scroll or tap.
        </p>
      )}
      {hint && <p role="status" className="relative z-40 mb-3 rounded-2xl border-2 border-chip px-4 py-3 font-body text-sm text-title">{hint}</p>}
      {pen && <PencilLayer onInk={onInk} clearKey={inkClear} />}
      {blocks.length > 0 && <Refreshers conceptId={conceptId} />}
      {lesson.loading && <Loading />}
      {lesson.error && <ErrorBox error={lesson.error} retry={lesson.reload} />}
      {concept.data && concept.data.prerequisites.length > 0 && (
        <p className="mb-3 font-body text-xs text-muted">Builds on: {concept.data.prerequisites.map((p) => p.name).join(", ")}</p>
      )}
      {lesson.data && (
        <article onClick={onTap} onContextMenu={(e) => e.preventDefault()} className="flex flex-col gap-4 select-none [-webkit-touch-callout:none]">
          {lesson.data.reviewed_by_person && <div><SourceLabel label="Reviewed by a person" /></div>}
          {blocks.length === 0 && <Muted>This lesson has no approved blocks yet.</Muted>}
          {blocks.map((b, i) => (
            <Fragment key={b.id}>
              <Block block={b} hl={pick && pick.blockId === b.id ? highlight(pick, b) : undefined} />
              {checkpoints.includes(i + 1) && <InlineCheck conceptId={conceptId} />}
            </Fragment>
          ))}
          {blocks.length > 0 && (
            <div className="flex flex-col gap-2 pb-2">
              <p className="m-0 text-center font-body text-xs text-muted">Done reading? The topic test checks what stuck.</p>
              <MainButton href={`/test?concept=${conceptId}`}>Take the topic test</MainButton>
            </div>
          )}
        </article>
      )}
      {ask && (
        <ExplainSheet
          pick={ask}
          conceptId={conceptId}
          blockText={(id) => {
            const b = blocks.find((x) => x.id === id);
            return b ? `Block ${b.position}: ${b.body.slice(0, 48)}${b.body.length > 48 ? "…" : ""}` : "Lesson block";
          }}
          onClose={() => { setAsk(null); setTapped(null); setHint(undefined); setInkClear((n) => n + 1); }}
        />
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

type Hl = { start: number; end: number } | { f: number };
const HL = "rounded bg-[#cfeee9] outline outline-2 outline-[#0B685F]/40";

export function Block({ block, hl, children }: { block: S["BlockOut"]; hl?: Hl; children?: React.ReactNode }) {
  if (block.kind === "formula")
    return (
      <div id={`b-${block.id}`} data-block={block.id} data-kind="formula" className="overflow-x-auto rounded-2xl bg-page px-3 py-2 text-center">
        <span data-fblock className={`inline-block cursor-pointer ${hl ? HL : ""}`} dangerouslySetInnerHTML={{ __html: tex(block.body, true) }} />
        {children}
      </div>
    );
  if (block.kind === "diagram")
    return (
      <figure id={`b-${block.id}`} data-block={block.id} className="rounded-2xl border-2 border-chip p-3">
        <figcaption className="font-body text-sm text-muted">{block.body || block.diagram_ref}</figcaption>
      </figure>
    );
  if (block.kind === "interactive")
    // A human-built widget (src/visuals). Taps inside it are the widget's own: they carry no data-piece, so tap-to-explain ignores them.
    return (
      <div id={`b-${block.id}`} data-block={block.id} data-kind="interactive" className="rounded-2xl border-2 border-chip p-3">
        <LazyInteractiveBlock block={block} />
        {children}
      </div>
    );
  const ps = pieces(block.body);
  const on = (p: Piece) =>
    !!hl && p.type !== "space" && ("f" in hl ? p.type === "formula" && p.index === hl.f : p.start < hl.end && p.end > hl.start);
  return (
    <p id={`b-${block.id}`} data-block={block.id} data-kind={block.kind} className="font-serif text-[16px] leading-[1.75] text-title [overflow-wrap:anywhere]">
      {ps.map((p, i) =>
        p.type === "space" ? (
          <span key={i}>{p.text}</span>
        ) : p.type === "formula" ? (
          <span key={i} data-piece={i} data-f={p.index} data-s={p.start} data-e={p.end} className={`cursor-pointer ${on(p) ? HL : ""}`} dangerouslySetInnerHTML={{ __html: tex(p.tex) }} />
        ) : (
          <span key={i} data-piece={i} data-w data-s={p.start} data-e={p.end} className={`cursor-pointer ${on(p) ? HL : ""}`}>{p.text}</span>
        ),
      )}
      {children}
    </p>
  );
}

/* ---------------- tap selection ---------------- */
type Tapped = { blockId: string; piece: number };
type Scope = "word" | "formula" | "line" | "concept";
const SCOPE_LABEL: Record<Scope, string> = { word: "This word", formula: "This formula", line: "This sentence", concept: "The whole idea" };

function scopesFor(t: Tapped, blocks: S["BlockOut"][]): Scope[] {
  if (t.piece < 0) return ["formula", "concept"];
  const b = blocks.find((x) => x.id === t.blockId);
  const p = b ? pieces(b.body)[t.piece] : undefined;
  return [p?.type === "formula" ? "formula" : "word", "line", "concept"];
}

function toPick(t: Tapped, scope: Scope, blocks: S["BlockOut"][], conceptId: string, conceptName?: string): Pick | null {
  const b = blocks.find((x) => x.id === t.blockId);
  if (!b) return null;
  if (scope === "concept") return { blockId: b.id, kind: "term", termId: conceptId, text: conceptName || "this idea" };
  if (t.piece < 0) return { blockId: b.id, kind: "term", termId: "f0", text: b.body };
  const ps = pieces(b.body);
  const p = ps[t.piece];
  if (!p || p.type === "space") return null;
  const cps = Array.from(b.body);
  if (scope === "line") {
    const sp = lineSpan(ps, t.piece);
    return { blockId: b.id, kind: "line", ...sp, text: cps.slice(sp.start, sp.end).join("") };
  }
  if (p.type === "formula") return { blockId: b.id, kind: "term", termId: `f${p.index}`, text: p.tex };
  const sp = wordSpan(p);
  return { blockId: b.id, kind: "word", ...sp, text: cps.slice(sp.start, sp.end).join("") };
}

/** Pencil result → a "line" selection: first line only (with a hint if the ink crossed lines), max 600 characters. */
function inkPick(ink: Ink, blocks: S["BlockOut"][]): { pick: Pick; hint?: string } | null {
  const b = blocks.find((x) => x.id === ink.blockId);
  if (!b) return null;
  if (ink.formulaBlock) return { pick: { blockId: b.id, kind: "term", termId: "f0", text: b.body } };
  const ps = pieces(b.body);
  const hits = ink.pieces.map((k) => ps[k]).filter((p): p is Exclude<Piece, { type: "space" }> => !!p && p.type !== "space");
  if (!hits.length) return null;
  const first = Math.min(...hits.map((p) => p.line));
  const kept = hits.filter((p) => p.line === first);
  let hint = kept.length < hits.length ? "Your mark went over more than one line, so only the first line is explained." : undefined;
  const start = Math.min(...kept.map((p) => p.start));
  let end = Math.max(...kept.map((p) => p.end));
  if (end - start > 600) {
    end = start + 600;
    hint = "That was long, so only the first 600 characters are explained.";
  }
  const text = Array.from(b.body).slice(start, end).join("");
  return { pick: { blockId: b.id, kind: "line", start, end, text }, hint };
}

function highlight(pick: Pick, b: S["BlockOut"]): Hl | undefined {
  if (pick.kind === "term") {
    if (pick.termId === "f0" && b.kind === "formula") return { start: 0, end: 1 };
    const m = /^f(\d+)$/.exec(pick.termId);
    return m ? { f: Number(m[1]) } : undefined;
  }
  return { start: pick.start, end: pick.end };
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
