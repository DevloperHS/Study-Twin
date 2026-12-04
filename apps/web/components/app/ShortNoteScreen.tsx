"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/src/lib/api";
import { saveFile } from "@/src/lib/download";
import { useLoad } from "@/src/lib/useLoad";
import { MathText } from "./MathText";
import { ICONS } from "./BottomSheet";
import { Card, Chip, Empty, ErrorBox, Loading, MainButton, Screen, SecondaryButton, Section } from "./ui";

/** "Your short note": one study session on one screen (GET /sessions/{id}/short-note), with Edit, Export and Done. */
export function ShortNoteScreen({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  // After a chapter study session the note comes first and "Start quiz" goes on (?next=). Only quiz pages of this app are allowed.
  const nextParam = useSearchParams().get("next");
  const next = nextParam && /^\/study\/[\w-]+\/quiz(\?[\w=&-]*)?$/.test(nextParam) ? nextParam : undefined;
  const note = useLoad(() => api.shortNote(sessionId), [sessionId]);
  const [busy, setBusy] = useState<"markdown" | "pdf">();
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  // The menu closes on Escape or a tap anywhere outside it.
  useEffect(() => {
    if (!menu) return;
    const out = (e: PointerEvent) => { if (!menuBox.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, [menu]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const n = note.data;

  async function exportAs(kind: "markdown" | "pdf") {
    setMenu(false);
    setBusy(kind);
    setMsg(undefined);
    try {
      if (kind === "markdown") {
        saveFile(new Blob([await api.shortNoteMarkdown(sessionId)], { type: "text/markdown;charset=utf-8" }), "study-twin-short-note.md");
      } else if (n) {
        const { buildShortNotePdf } = await import("@/src/lib/shortNotePdf");
        saveFile(await buildShortNotePdf(n), "study-twin-short-note.pdf");
      }
      setMsg({ ok: true, text: kind === "markdown" ? "Your note was saved as Markdown." : "Your note was saved as a PDF." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "The note could not be exported. Please try again." });
    }
    setBusy(undefined);
  }

  return (
    <Screen
      title="Your short note"
      back="/timer"
      right={
        <div className="flex shrink-0 items-center">
        <button
          type="button"
          aria-label="Add note"
          disabled={!n}
          onClick={() => setAdding(true)}
          className="press flex size-12 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-brand outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16l-1 4zM14 7l3 3" /></svg>
        </button>
        <div ref={menuBox} className="relative z-40 shrink-0">
          <button
            type="button"
            aria-label="More"
            aria-haspopup="menu"
            aria-expanded={menu}
            disabled={!n}
            onClick={() => setMenu((v) => !v)}
            className="press flex size-12 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-brand outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
          </button>
          {menu && (
            <div role="menu" aria-label="Export" className="motion-enter absolute top-12 right-1 w-56 rounded-2xl border-2 border-chip bg-white py-1 shadow-lg">
              {([["pdf", "Export as PDF"], ["markdown", "Export as Markdown"]] as const).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  role="menuitem"
                  disabled={!!busy}
                  onClick={() => exportAs(kind)}
                  className="press-fade flex min-h-12 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 text-left font-body text-[15px] text-title outline-offset-[-3px] focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center text-[#4b5563]">{ICONS.download}</span>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        </div>
      }
      footer={
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <SecondaryButton onClick={() => router.push("/notes")}>Edit</SecondaryButton>
            <MainButton href={next ?? "/home"}>{next ? "Start quiz" : "Done"}</MainButton>
          </div>
        </div>
      }
    >
      {note.loading && <Loading />}
      {note.error && <ErrorBox error={note.error} retry={note.reload} />}
      {msg && <p role="status" className={`motion-enter mb-3 font-body text-sm ${msg.ok ? "text-title" : "text-[#b42318]"}`}>{msg.text}</p>}
      {n && (
        <>
          <p className="mb-4 font-body text-sm text-muted">Study time: {n.minutes} min</p>
          <Part title="What you studied" empty="Nothing opened in this session." count={n.studied.length}>
            {n.studied.map((s) => (
              <Card key={s.concept_id}><p className="font-display text-[15px] font-semibold text-title">{s.title}</p><p className="font-body text-sm text-muted">{s.blocks_opened} block{s.blocks_opened === 1 ? "" : "s"} opened</p></Card>
            ))}
          </Part>
          <Part title="Explanations you saved" empty="No explanation saved." count={n.explained.length}>
            {n.explained.map((e) => (
              <Card key={e.note_id}>
                <p className="font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">{e.ai_generated ? "AI explanation" : e.kind}{e.concept_title ? ` · ${e.concept_title}` : ""}</p>
                <p className="mt-1 font-body text-sm leading-5 whitespace-pre-line text-title"><MathText text={e.text} /></p>
              </Card>
            ))}
          </Part>
          <Part title="Open doubts" empty="No doubts marked." count={n.doubts.length}>
            {n.doubts.map((d) => (
              <Card key={d.note_id}>
                <p className="font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">{d.status === "resolved" ? "Cleared" : "Open"}{d.concept_title ? ` · ${d.concept_title}` : ""}</p>
                <p className="mt-1 font-body text-sm leading-5 whitespace-pre-line text-title"><MathText text={d.text} /></p>
              </Card>
            ))}
          </Part>
          <Part title="Questions you struggled with" empty="None." count={n.struggled_questions.length}>
            {n.struggled_questions.map((q) => (
              <Card key={q.note_id}>
                <p className="font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">{q.status === "resolved" ? "Solved" : "Open"}{q.concept_title ? ` · ${q.concept_title}` : ""}</p>
                <p className="mt-1 font-body text-sm leading-5 whitespace-pre-line text-title"><MathText text={q.text} /></p>
              </Card>
            ))}
          </Part>
          <Part title="Weak concepts" empty="None right now." count={n.weak_concepts.length}>
            {n.weak_concepts.map((w) => <Card key={w.concept_id}><p className="font-body text-sm text-title">{w.title} <span className="text-muted">({w.state})</span></p></Card>)}
          </Part>
          <Part title="Due for revision next" empty="Nothing due." count={n.due_next.length}>
            {n.due_next.map((d) => <Card key={d.item_id}><p className="font-display text-[15px] font-semibold text-title">{d.title}</p><p className="font-body text-sm text-muted">{d.why}</p></Card>)}
          </Part>
        </>
      )}
      {adding && (
        <AddNote
          sessionId={sessionId}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            setMsg({ ok: true, text: "Added to your short note." });
            note.reload();
          }}
        />
      )}
    </Screen>
  );
}

/** Write your own note or doubt for this session, in a centred popup (POST /notes, source "manual", with the session id). */
function AddNote({ sessionId, onClose, onSaved }: { sessionId: string; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<"explanation" | "doubt">("explanation");
  const [text, setText] = useState("");
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [busy, onClose]);

  async function save() {
    setBusy(true);
    setErr(undefined);
    try {
      await api.addNote({ text: text.trim(), kind, source: "manual", session_id: sessionId });
      onSaved();
      return;
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "The note could not be saved. Please try again."));
    }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="add-note-title" className="motion-enter w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl">
        <h2 id="add-note-title" className="font-display text-lg font-bold text-title">Add note</h2>
        <div role="group" aria-label="What is it" className="mt-3 mb-3 flex gap-2">
          <Chip on={kind === "explanation"} onClick={() => setKind("explanation")}>Note</Chip>
          <Chip on={kind === "doubt"} onClick={() => setKind("doubt")}>Doubt</Chip>
        </div>
        <label className="block font-body text-sm text-title">
          {kind === "doubt" ? "What are you unsure about?" : "Your note"}
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={4000} className="mt-1 block w-full rounded-xl border-2 border-chip p-3 font-body text-[15px]" />
        </label>
        {err && <div className="mt-3"><ErrorBox error={err} /></div>}
        <div className="mt-4 flex gap-2">
          <SecondaryButton disabled={busy} onClick={onClose}>Cancel</SecondaryButton>
          <MainButton disabled={busy || !text.trim()} onClick={save}>{busy ? "Saving…" : "Save"}</MainButton>
        </div>
      </div>
    </div>
  );
}

function Part({ title, empty, count, children }: { title: string; empty: string; count: number; children: React.ReactNode }) {
  return (
    <Section title={title}>
      {count === 0 ? <Empty title={empty} /> : <div className="flex flex-col gap-2">{children}</div>}
    </Section>
  );
}
