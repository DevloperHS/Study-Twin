"use client";

import { useEffect, useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { tex } from "@/src/lib/math";
import { ReportSheet } from "./ReportSheet";
import { ErrorBox, SourceLabel } from "./ui";

export type Pick =
  | { blockId: string; kind: "word" | "line" | "formula"; start: number; end: number; text: string }
  | { blockId: string; kind: "term"; termId: string; text: string };

type Mode = S["ExplainRequest"]["mode"];
const MODES: { mode: Mode; label: string }[] = [
  { mode: "simpler", label: "Simpler" },
  { mode: "steps", label: "Show steps" },
  { mode: "example", label: "Give an example" },
];

/** Renders `$...$` inside an explanation with KaTeX; everything else stays plain text. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("$") && p.endsWith("$") && p.length > 2 ? <span key={i} dangerouslySetInnerHTML={{ __html: tex(p.slice(1, -1)) }} /> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

/** Bottom sheet for POST /explain. Every answer shows its label ("AI explanation" or "Reviewed by a person"). */
export function ExplainSheet({
  pick,
  conceptId,
  blockText,
  onClose,
}: {
  pick: Pick;
  conceptId: string;
  /** Block id → short text, to show which lesson blocks the answer came from. */
  blockText: (id: string) => string;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("explain");
  const [res, setRes] = useState<{ key: string; data?: S["ExplainResponse"]; error?: ApiError }>({ key: "" });
  const [saved, setSaved] = useState<string>();
  const [report, setReport] = useState(false);
  const key = JSON.stringify([pick, mode]);
  const loading = res.key !== key;

  useEffect(() => {
    let live = true;
    const selection: S["ExplainRequest"]["selection"] = pick.kind === "term" ? { term_id: pick.termId } : { start: pick.start, end: pick.end, kind: pick.kind };
    api
      .explain({ block_id: pick.blockId, selection, mode })
      .then((data) => live && setRes({ key, data }))
      .catch((error) => live && setRes({ key, error }));
    return () => {
      live = false;
    };
  }, [key, pick, mode]);

  async function save() {
    const d = res.data;
    if (!d) return;
    try {
      await api.addNote({
        text: pick.text.slice(0, 2000),
        note: d.text.slice(0, 4000),
        kind: pick.kind === "formula" || (pick.kind === "term" && /^f\d+$/.test(pick.termId)) ? "formula" : mode === "example" ? "example" : "explanation",
        source_block_id: pick.blockId,
        concept_id: conceptId,
      });
      setSaved("Saved to your notes.");
    } catch (e) {
      setSaved((e as ApiError).code === "offline" ? "Saving needs internet." : (e as ApiError).message);
    }
  }

  const d = !loading ? res.data : undefined;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ex-title"
        className="flex max-h-[78dvh] w-full max-w-[480px] flex-col rounded-t-3xl bg-white shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-2 border-b border-chip px-5 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <h2 id="ex-title" className="font-display text-base font-bold text-title">Explain</h2>
            <p className="mt-0.5 line-clamp-2 font-serif text-sm text-muted">“{pick.text}”</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-brand">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
          {loading && (
            <div role="status" className="flex flex-col gap-2">
              <span className="sr-only">Getting an explanation…</span>
              {[0, 1, 2].map((i) => <div key={i} className="h-4 rounded-full bg-chip motion-safe:animate-pulse" style={{ width: `${90 - i * 18}%` }} />)}
            </div>
          )}
          {!loading && res.error && <ErrorBox error={res.error} />}
          {d && (
            <>
              <SourceLabel label={d.label} />
              {d.fallback && d.reason === "limit" && <p className="mt-2 font-body text-xs text-muted">You have asked a lot today, so this is the reviewed text from the lesson.</p>}
              <div className="mt-3 font-body text-[15px] leading-6 whitespace-pre-line text-title"><Rich text={d.text} /></div>
              {d.has_numbers && d.label === "AI explanation" && <p className="mt-2 font-body text-xs text-muted">AI can make mistakes with numbers. Check them against the lesson.</p>}
              {d.source_block_ids.length > 0 && (
                <div className="mt-4">
                  <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">From the lesson</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {d.source_block_ids.map((id) => (
                      <li key={id}>
                        <a href={`#b-${id}`} onClick={onClose} className="font-body text-sm text-brand underline">{blockText(id)}</a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {saved && <p role="status" className="mt-3 font-body text-sm text-title">{saved}</p>}
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-chip px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              disabled={loading}
              aria-pressed={mode === m.mode}
              onClick={() => { setSaved(undefined); setMode(m.mode); }}
              className={`min-h-11 cursor-pointer rounded-full border-2 px-4 font-display text-sm font-medium disabled:opacity-45 ${mode === m.mode ? "border-brand bg-brand text-white" : "border-chip bg-white text-title"}`}
            >
              {m.label}
            </button>
          ))}
          <button type="button" disabled={!d || !!saved} onClick={save} className="min-h-11 cursor-pointer rounded-full border-2 border-brand bg-white px-4 font-display text-sm font-medium text-brand disabled:opacity-45">
            Save as note
          </button>
          <button type="button" disabled={!d} onClick={() => setReport(true)} className="min-h-11 cursor-pointer rounded-full border-0 bg-transparent px-2 font-display text-sm text-muted underline disabled:opacity-45">
            Report a problem
          </button>
        </div>
      </div>
      {report && <ReportSheet target={{ type: "explanation", id: pick.blockId, label: `the explanation of “${pick.text.slice(0, 40)}”` }} onClose={() => setReport(false)} />}
    </div>
  );
}
