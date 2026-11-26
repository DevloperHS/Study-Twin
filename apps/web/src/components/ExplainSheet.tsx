"use client";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Target } from "@/components/BlockCard";
import { ReportProblem } from "@/components/ReportProblem";
import { ApiFailure, apiFetch } from "@/lib/api";
import { recordSignal } from "@/lib/events";
import { saveNote, type NoteSource } from "@/lib/notes-store";
import { syncNotes } from "@/lib/notes-sync";
import type { LessonBlock } from "@/lib/queries";
import { buildSelection, type Selection, type SelectionKind } from "@/lib/selection";
import { useOnline } from "@/lib/online";

type Mode = "explain" | "simpler" | "steps" | "example";

// Shape of POST /explain (docs/specs/explain.md).
type ExplainResponse = {
  text: string;
  label: string;
  source_block_ids: string[];
  fallback: boolean;
  reason: string | null;
  has_numbers?: boolean;
};

const MODES: { mode: Mode; label: string; note: NoteSource }[] = [
  { mode: "explain", label: "Explain", note: "explanation" },
  { mode: "simpler", label: "Simpler", note: "explanation" },
  { mode: "steps", label: "Show the steps", note: "explanation" },
  { mode: "example", label: "Give an example", note: "example" },
];

type Props = { target: Target | null; blocks: LessonBlock[]; conceptId: string; onClose: () => void };

const btn = "min-h-11 rounded-lg border border-black bg-white px-4 font-semibold";

function excerpt(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 90 ? `${t.slice(0, 90)}…` : t;
}

export function ExplainSheet({ target, blocks, conceptId, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const online = useOnline();
  const [scope, setScope] = useState<SelectionKind>("word");
  const [answer, setAnswer] = useState<ExplainResponse | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const block = target?.block;
  const token = target?.token;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (target && !el.open) el.showModal();
    if (!target && el.open) el.close();
  }, [target]);

  useEffect(() => {
    if (!target) return;
    setScope(target.token.kind === "formula" ? "formula" : target.token.text === "" ? "line" : "word");
    setAnswer(null);
    setProblem(null);
    setSavedNote(null);
    recordSignal({ type: "text_selected", concept_id: conceptId, details: { position: target.block.position } });
  }, [target, conceptId]);

  const selected = (() => {
    if (!block || !token) return "";
    if (scope === "line") {
      const s = buildSelection(block.body, token, "line") as { start: number; end: number };
      return block.body.slice(s.start, s.end);
    }
    return token.kind === "formula" ? (token.latex ?? token.text) : token.text;
  })();

  const ask = useMutation({
    mutationFn: async (mode: Mode) => {
      if (!block || !token) throw new Error("nothing selected");
      const selection: Selection = buildSelection(block.body, token, scope);
      return apiFetch<ExplainResponse>("/api/v1/explain", { method: "POST", body: { block_id: block.id, selection, mode } });
    },
    onMutate: () => {
      setAnswer(null);
      setProblem(null);
      setSavedNote(null);
    },
    onSuccess: (data) => setAnswer(data),
    onError: (e) => {
      if (e instanceof ApiFailure && e.code === "network") setProblem("AI explanations need internet. You are offline.");
      else if (e instanceof ApiFailure && (e.status === 404 || e.status === 405))
        setProblem("AI explanations are not available yet on this server.");
      else if (e instanceof ApiFailure && e.status === 429) setProblem("You have reached today's limit for AI explanations.");
      else setProblem(e.message || "The AI explanation could not be made right now.");
    },
  });

  const note = useMutation({
    mutationFn: async () => {
      if (!block) throw new Error("nothing selected");
      const text = answer?.text ?? selected;
      const source: NoteSource = answer ? "explanation" : scope === "formula" ? "formula" : "line";
      await saveNote({ text, blockId: block.id, conceptId, source });
      const res = await syncNotes();
      return res.waiting > 0 ? "Saved on this device." : "Saved.";
    },
    onSuccess: (m) => setSavedNote(m),
  });

  const used = answer?.source_block_ids
    .map((id) => blocks.find((b) => b.id === id))
    .filter((b): b is LessonBlock => !!b);
  const isAI = !!answer && !answer.fallback;
  const scopes: { kind: SelectionKind; label: string }[] =
    token?.kind === "formula"
      ? [{ kind: "formula", label: "This formula" }, { kind: "line", label: "The whole line" }]
      : token?.text === ""
        ? [{ kind: "line", label: "The whole line" }]
        : [{ kind: "word", label: "This word" }, { kind: "line", label: "The whole line" }];

  return (
    <dialog
      ref={dialog}
      aria-labelledby="sheet-title"
      onClose={onClose}
      onKeyDown={(e) => {
        // Keep Tab inside the sheet: from the last control go to the first, and the other way round.
        if (e.key !== "Tab") return;
        const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled]), textarea, input, a[href]") ?? []);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current?.close();
      }}
      className="sheet-in fixed inset-x-0 bottom-0 top-auto m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-2xl border-0 bg-white p-0 text-black backdrop:bg-black/40"
    >
      {target ? (
        <div className="mx-auto max-w-[40rem] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="m-0 text-sm text-muted">You selected</p>
              <h2 id="sheet-title" className="m-0 break-words text-xl font-semibold" data-testid="sheet-selected">
                {selected}
              </h2>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 min-w-11 shrink-0 rounded-lg border border-line px-3 font-medium">
              Close
            </button>
          </div>

          {scopes.length > 1 ? (
            <div role="group" aria-label="What to explain" className="mt-3 flex gap-2">
              {scopes.map((s) => (
                <button
                  key={s.kind}
                  type="button"
                  aria-pressed={scope === s.kind}
                  onClick={() => {
                    setScope(s.kind);
                    setAnswer(null);
                  }}
                  className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${scope === s.kind ? "border-2 border-black font-semibold" : "border-line"}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-2">
            {MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                data-testid={`mode-${m.mode}`}
                disabled={ask.isPending}
                onClick={() => ask.mutate(m.mode)}
                className={btn}
              >
                {m.label}
              </button>
            ))}
          </div>
          {!online ? (
            <p role="status" className="mb-0 mt-3 text-sm text-muted">
              You are offline. AI explanations need internet.
            </p>
          ) : null}

          <div aria-live="polite" className="mt-4">
            {ask.isPending ? <p className="m-0 text-muted">Asking…</p> : null}
            {problem ? (
              <div role="alert" data-testid="explain-problem">
                <p className="m-0 font-semibold">{problem}</p>
                <p className="mb-0 mt-2 text-sm text-muted">Reviewed by a person (the lesson text you tapped):</p>
                <blockquote className="m-0 mt-1 border-l-4 border-line pl-3">{block ? excerpt(block.body) : ""}</blockquote>
              </div>
            ) : null}
            {answer ? (
              <div data-testid="explain-answer">
                <p className="m-0 text-sm font-semibold" data-testid="answer-label">
                  {isAI ? "AI explanation" : "Reviewed by a person"}
                </p>
                {answer.fallback ? (
                  <p className="m-0 mb-1 text-sm text-muted" data-testid="answer-fallback">
                    {answer.reason === "limit"
                      ? "The AI limit was reached, so this is the lesson text itself."
                      : "The AI was not used. This is the lesson text itself."}
                  </p>
                ) : null}
                <p className="m-0 mt-1 whitespace-pre-line">{answer.text}</p>
                {isAI && answer.has_numbers ? (
                  <p className="m-0 mt-2 text-sm text-muted" data-testid="numbers-note">
                    This explanation has numbers in it. Check them against your lesson.
                  </p>
                ) : null}
                {used && used.length > 0 ? (
                  <div className="mt-3">
                    <p className="m-0 text-sm font-semibold">Lesson content used</p>
                    <ul className="m-0 pl-5 text-sm text-muted">
                      {used.map((b) => (
                        <li key={b.id}>{excerpt(b.body)}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {isAI ? (
                  <div className="mt-1">
                    <ReportProblem targetType="explanation" targetId={block?.id ?? null} label="Report a problem with this explanation" />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button type="button" data-testid="save-note" onClick={() => note.mutate()} disabled={note.isPending} className={btn}>
              Save as a note
            </button>
            {savedNote ? (
              <span role="status" data-testid="note-saved" className="text-sm text-muted">
                {savedNote}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
