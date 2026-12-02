"use client";

import { useEffect, useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { tex } from "@/src/lib/math";
import { ReportSheet } from "./ReportSheet";
import { BottomSheet, ICONS, SheetItem } from "./BottomSheet";
import { ErrorBox, SourceLabel } from "./ui";

export type Pick =
  | { blockId: string; kind: "word" | "line" | "formula"; start: number; end: number; text: string }
  | { blockId: string; kind: "term"; termId: string; text: string };

type Mode = S["ExplainRequest"]["mode"];
/** "Plain explanation" goes back to the first answer after trying another mode. */
const MODES: { mode: "explain" | "simpler" | "steps" | "example"; label: string }[] = [
  { mode: "explain", label: "Plain explanation" },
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
  source = "tap",
  onClose,
}: {
  pick: Pick;
  conceptId: string;
  /** How the line was chosen: a tap, or the pencil. Saved with the note. */
  source?: "tap" | "pencil";
  /** Block id → short text, to show which lesson blocks the answer came from. */
  blockText: (id: string) => string;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<Mode>("explain");
  const [res, setRes] = useState<{ key: string; data?: S["ExplainResponse"]; error?: ApiError }>({ key: "" });
  /** Outcome of "Save to note". Only a success locks the button; after a failure the student can try again. */
  const [saved, setSaved] = useState<{ ok: boolean; text: string }>();
  const [saving, setSaving] = useState<"note" | "doubt" | false>(false);
  const [doubted, setDoubted] = useState(false);
  /** The answer on screen is saved; asking for another mode makes a new answer that can be saved again. */
  const [noteDone, setNoteDone] = useState(false);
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

  /** The running study session, if there is one, so the note shows up in that session's short note. */
  async function sessionId(): Promise<string | null> {
    try {
      return (await api.currentSession()).session?.id ?? null;
    } catch {
      return null;
    }
  }

  function fail(e: unknown) {
    const err = e instanceof ApiError ? e : undefined;
    setSaved({ ok: false, text: err?.code === "offline" ? "Saving needs internet. Try again when you are online." : `${err?.message || "Could not save the note."} You can try again.` });
  }

  /** "Save to note": the AI answer, with the line it explains. */
  async function save() {
    const d = res.data;
    if (!d || saving) return;
    setSaving("note");
    setSaved(undefined);
    try {
      await api.addNote({
        text: pick.text.slice(0, 2000),
        note: d.text.slice(0, 4000),
        kind: pick.kind === "formula" || (pick.kind === "term" && /^f\d+$/.test(pick.termId)) ? "formula" : mode === "example" ? "example" : "explanation",
        source_block_id: pick.blockId,
        concept_id: conceptId,
        source,
        ai_generated: d.label === "AI explanation",
        session_id: await sessionId(),
      });
      setNoteDone(true);
      setSaved({ ok: true, text: "Saved to your notes." });
    } catch (e) {
      fail(e);
    }
    setSaving(false);
  }

  /** "Mark as doubt": the chosen line itself, kept as an open doubt. It does not need the explanation to have loaded. */
  async function markDoubt() {
    if (saving || doubted) return;
    setSaving("doubt");
    setSaved(undefined);
    try {
      await api.addNote({ text: pick.text.slice(0, 2000), kind: "doubt", source_block_id: pick.blockId, concept_id: conceptId, source, session_id: await sessionId() });
      setDoubted(true);
      setSaved({ ok: true, text: "Marked as a doubt. Find it in Notes under Doubts." });
    } catch (e) {
      fail(e);
    }
    setSaving(false);
  }

  const d = !loading ? res.data : undefined;
  return (
    <>
      <BottomSheet title="Explain" subtitle={<span className="line-clamp-2 font-serif">“{pick.text}”</span>} onClose={onClose} cancelLabel="Close">
        <div aria-live="polite">
          {loading && (
            <div role="status" className="motion-fade flex flex-col gap-2 py-1">
              <span className="sr-only">Getting an explanation…</span>
              {[0, 1, 2].map((i) => <div key={i} aria-hidden="true" className="skeleton h-4 rounded-full" style={{ width: `${90 - i * 18}%` }} />)}
            </div>
          )}
          {!loading && res.error && <ErrorBox error={res.error} />}
          {saved && <p role="status" className={`motion-enter mt-3 font-body text-sm ${saved.ok ? "text-title" : "text-[#b42318]"}`}>{saved.text}</p>}
          {d && (
            <div className="motion-enter">
              <SourceLabel label={d.label} />
              {d.fallback && d.reason === "limit" && <p className="mt-2 font-body text-xs text-muted">You have asked a lot today, so this is the reviewed text from the lesson.</p>}
              <div className="mt-3 font-body text-[15px] leading-6 whitespace-pre-line text-title"><Rich text={d.text} /></div>
              {d.has_numbers && d.label === "AI explanation" && <p className="mt-2 font-body text-xs text-muted">AI can make mistakes with numbers. Check them against the lesson.</p>}
              {d.source_block_ids.length > 0 && (
                <div className="mt-3">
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
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-col">
          {MODES.map((m) => (
            <SheetItem key={m.mode} icon={ICONS[m.mode]} label={m.label} disabled={loading} pressed={mode === m.mode} onClick={() => { setSaved(undefined); setNoteDone(false); setMode(m.mode); }} />
          ))}
          <SheetItem icon={ICONS.save} label={saving === "note" ? "Saving…" : "Save to note"} disabled={!d || !!saving || noteDone} onClick={save} />
          <SheetItem icon={ICONS.doubt} label={saving === "doubt" ? "Saving…" : doubted ? "Marked as doubt" : "Mark as doubt"} disabled={!!saving || doubted} onClick={markDoubt} />
          <SheetItem icon={ICONS.report} label="Report a problem" disabled={!d} onClick={() => setReport(true)} />
        </div>
      </BottomSheet>
      {report && <ReportSheet target={{ type: "explanation", id: pick.blockId, label: `the explanation of “${pick.text.slice(0, 40)}”` }} onClose={() => setReport(false)} />}
    </>
  );
}
