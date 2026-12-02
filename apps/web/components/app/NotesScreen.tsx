"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { useCurrentSubject } from "@/src/lib/current";
import { updateKept, withOffline } from "@/src/lib/offline";
import { useLoad } from "@/src/lib/useLoad";
import { BottomSheet } from "./BottomSheet";
import { Card, Chip, Confirm, Empty, ErrorBox, Loading, MainButton, Muted, OfflineNote, Screen, Section } from "./ui";

type Notes = S["NoteList"] & { offlineCopyAt?: number };
type Filters = { type?: S["SearchResult"]["type"]; onlySubject: boolean; chapterId?: string };

/** Keeps the offline copies of the notes lists (offline.ts keys `notes.*`) in step with an edit or a delete. */
function updateOfflineNotes(fn: (notes: S["NoteOut"][]) => S["NoteOut"][]) {
  updateKept<S["NoteList"]>("notes.", (v) => ({ ...v, notes: fn(v.notes ?? []) }));
}
type View = "saved" | "doubt" | "question" | undefined;
const VIEWS: { v: View; label: string }[] = [
  { v: undefined, label: "All" },
  { v: "saved", label: "Saved" },
  { v: "doubt", label: "Doubts" },
  { v: "question", label: "Questions" },
];
const inView = (n: S["NoteOut"], v: View) => (v === "saved" ? n.kind !== "doubt" && n.kind !== "question" : v ? n.kind === v : true);
const KIND_LABEL: Record<string, string> = { doubt: "Doubt", question: "Question" };
const TYPES: { v?: S["SearchResult"]["type"]; label: string }[] = [
  { label: "All" },
  { v: "note", label: "My notes" },
  { v: "explanation", label: "Lessons" },
  { v: "concept", label: "Topics" },
  { v: "mistake", label: "Mistakes" },
];

/** Saved notes (GET/PATCH/DELETE /notes) and search (GET /search) with subject, chapter and type filters. */
export function NotesScreen() {
  const subject = useCurrentSubject();
  const slug = subject?.slug;
  const [chapterId, setChapterId] = useState<string>();
  const chapters = useLoad(() => (slug ? api.chapters(slug) : Promise.resolve(null)), [slug]);
  const notes = useLoad<Notes>(() => withOffline(`notes.${chapterId || "all"}`, () => api.notes(chapterId ? { chapter_id: chapterId } : undefined)), [chapterId]);
  const names = useConceptNames(notes.data?.notes.map((n) => n.concept_id).filter((x): x is string => !!x) ?? []);

  const [view, setView] = useState<View>();
  const [statusErr, setStatusErr] = useState<ApiError>();
  const shown = notes.data?.notes.filter((n) => inView(n, view)) ?? [];
  /** Doubts and questions can be marked solved, and opened again. */
  async function toggleStatus(n: S["NoteOut"]) {
    setStatusErr(undefined);
    try {
      const next = await api.editNote(n.id, { status: n.status === "resolved" ? "open" : "resolved" });
      if (notes.data) notes.setData({ ...notes.data, notes: notes.data.notes.map((x) => (x.id === next.id ? next : x)) });
      updateOfflineNotes((list) => list.map((x) => (x.id === next.id ? next : x)));
    } catch (e) {
      setStatusErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "The status could not be changed. Please try again."));
    }
  }

  const [q, setQ] = useState("");
  const [type, setType] = useState<S["SearchResult"]["type"]>();
  const [onlySubject, setOnlySubject] = useState(true);
  const [found, setFound] = useState<{ data?: S["SearchResponse"]; error?: ApiError; busy?: boolean }>({});
  const [edit, setEdit] = useState<S["NoteOut"] | null>(null);
  const [del, setDel] = useState<S["NoteOut"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [delErr, setDelErr] = useState<ApiError>();
  // Only the latest search may show its answer: an older, slower one is ignored.
  const seq = useRef(0);

  async function search(e?: React.FormEvent | null, f: Filters = { type, onlySubject, chapterId }) {
    e?.preventDefault();
    const n = ++seq.current;
    if (!q.trim()) return setFound({});
    setFound({ busy: true });
    try {
      const data = await api.search({ q: q.trim(), type: f.type, subject: f.onlySubject ? slug : undefined, chapter_id: f.chapterId });
      if (n === seq.current) setFound({ data });
    } catch (error) {
      if (n === seq.current) setFound({ error: error instanceof ApiError ? error : new ApiError(0, "unknown", "Search did not work. Please try again.") });
    }
  }
  /** A filter changed: if results are showing, search again with the new filters. */
  const searching = !!(found.busy || found.data || found.error);
  function filter(next: Partial<Filters>) {
    const f = { type, onlySubject, chapterId, ...next };
    setType(f.type);
    setOnlySubject(f.onlySubject);
    setChapterId(f.chapterId);
    if (searching) void search(null, f);
  }

  return (
    <Screen title="Notes and search" back="/home">
      <form onSubmit={search} role="search" className="mb-3 flex gap-2">
        <label className="sr-only" htmlFor="q">Search</label>
        <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={200} placeholder="Search notes and lessons" className="min-h-12 min-w-0 flex-1 rounded-[24px] border-2 border-chip px-4 font-body text-[15px]" />
        <button type="submit" className="press min-h-12 shrink-0 cursor-pointer rounded-[24px] border-0 bg-brand px-5 font-display text-base font-medium text-white">Search</button>
      </form>
      <div role="group" aria-label="Type" className="mb-2 flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((t) => (
          <Chip key={t.label} className="shrink-0" on={type === t.v} onClick={() => filter({ type: t.v })}>{t.label}</Chip>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {slug && <Chip on={onlySubject} onClick={() => filter({ onlySubject: !onlySubject })}>Only {subject?.label}</Chip>}
        {chapters.data && chapters.data.chapters.length > 0 && (
          <label className="flex min-h-11 items-center gap-2 font-body text-sm text-title">
            <span className="sr-only">Chapter</span>
            <select value={chapterId || ""} onChange={(e) => filter({ chapterId: e.target.value || undefined })} className="min-h-11 max-w-[220px] rounded-full border-2 border-chip bg-white px-3 font-body text-sm">
              <option value="">All chapters</option>
              {chapters.data.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
        )}
      </div>

      {searching && (
        <Section
          title="Search results"
          action={
            <button
              type="button"
              onClick={() => {
                seq.current++;
                setFound({});
              }}
              className="press min-h-11 cursor-pointer border-0 bg-transparent font-display text-sm text-brand"
            >
              Clear
            </button>
          }
        >
          <OfflineNote what="Search" />
          {found.busy && <Loading label="Searching…" />}
          {found.error && <ErrorBox error={found.error} retry={() => void search()} />}
          {found.data?.notice && <Muted>{found.data.notice}</Muted>}
          {found.data && !found.data.results?.length && <Empty title="Nothing found">Try other words.</Empty>}
          {found.data?.results?.map((r) => <Result key={`${r.type}-${r.id}`} r={r} />)}
        </Section>
      )}

      <Section title="My notes">
        <div role="group" aria-label="Show" className="flex gap-2 overflow-x-auto pb-1">
          {VIEWS.map((x) => (
            <Chip key={x.label} className="shrink-0" on={view === x.v} onClick={() => setView(x.v)}>{x.label}</Chip>
          ))}
        </div>
        {statusErr && <ErrorBox error={statusErr} />}
        {notes.data?.offlineCopyAt && <p role="status" className="rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">{"You're offline."} These are the notes saved on this phone.</p>}
        {notes.loading && <Loading />}
        {notes.error && <ErrorBox error={notes.error} retry={notes.reload} />}
        {notes.data && notes.data.notes.length === 0 && <Empty title="No notes yet">In a lesson, tap a word and choose “Save to note” or “Mark as doubt”.</Empty>}
        {notes.data && notes.data.notes.length > 0 && shown.length === 0 && <Empty title="Nothing here yet">Try another filter.</Empty>}
        {shown.map((n) => (
          <Card key={n.id}>
            <p className="font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">
              {n.ai_generated ? "AI explanation" : (KIND_LABEL[n.kind] ?? n.kind)}
              {n.status ? ` · ${n.status === "resolved" ? (n.kind === "question" ? "solved" : "cleared") : "open"}` : ""}
            </p>
            <p className="mt-1 font-serif text-[15px] text-title">“{n.text}”</p>
            <p className="mt-2 font-body text-sm leading-5 whitespace-pre-line text-title">{n.note}</p>
            {n.concept_id && (
              <Link href={`/learn/concept/${n.concept_id}${n.source_block_id ? `#b-${n.source_block_id}` : ""}`} className="mt-2 inline-flex min-h-11 items-center font-body text-sm text-brand underline">
                From: {names[n.concept_id] || "the lesson"}
              </Link>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {n.status && <Chip onClick={() => void toggleStatus(n)}>{n.status === "resolved" ? "Open again" : n.kind === "question" ? "Mark solved" : "Mark cleared"}</Chip>}
              <Chip onClick={() => setEdit(n)}>Edit</Chip>
              <Chip
                onClick={() => {
                  setDelErr(undefined);
                  setDel(n);
                }}
              >
                Delete
              </Chip>
            </div>
          </Card>
        ))}
      </Section>

      {edit && (
        <EditNote
          note={edit}
          onClose={() => setEdit(null)}
          onSaved={(n) => {
            if (notes.data) notes.setData({ ...notes.data, notes: notes.data.notes.map((x) => (x.id === n.id ? n : x)) });
            updateOfflineNotes((list) => list.map((x) => (x.id === n.id ? n : x)));
            setEdit(null);
          }}
        />
      )}
      <Confirm
        open={!!del}
        title="Delete this note?"
        body={
          <>
            It is removed from your notes for good.
            {delErr && (
              <div className="mt-3">
                <ErrorBox error={delErr} />
              </div>
            )}
          </>
        }
        confirm="Delete note"
        busy={busy}
        onClose={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          setBusy(true);
          setDelErr(undefined);
          try {
            await api.deleteNote(del.id);
            if (notes.data) notes.setData({ ...notes.data, notes: notes.data.notes.filter((x) => x.id !== del.id) });
            updateOfflineNotes((list) => list.filter((x) => x.id !== del.id));
            setDel(null);
          } catch (e) {
            setDelErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "The note could not be deleted. Please try again."));
          }
          setBusy(false);
        }}
      />
    </Screen>
  );
}

function Result({ r }: { r: S["SearchResult"] }) {
  const href = r.link.note_id
    ? "#"
    : r.link.concept_id
      ? `/learn/concept/${r.link.concept_id}${r.link.block_id ? `#b-${r.link.block_id}` : ""}`
      : r.link.chapter_id
        ? `/learn/chapter/${r.link.chapter_id}`
        : "#";
  const body = (
    <>
      <span className="block font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">{r.type === "explanation" ? "lesson" : r.type}</span>
      <span className="mt-0.5 block font-display text-[15px] font-semibold text-title">{r.title}</span>
      {r.snippet && <span className="mt-1 block font-body text-sm leading-5 text-muted">{r.snippet}</span>}
      <span className="mt-1 block font-body text-xs text-muted">Source: {r.source}</span>
    </>
  );
  // A note result has no page of its own (the note is in "My notes" below), so it is shown as a plain card.
  return href === "#" ? <Card>{body}</Card> : <Link href={href} className="press block rounded-3xl border-2 border-chip bg-white p-4 outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand">{body}</Link>;
}

function EditNote({ note, onClose, onSaved }: { note: S["NoteOut"]; onClose: () => void; onSaved: (n: S["NoteOut"]) => void }) {
  const [text, setText] = useState(note.note);
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  return (
    <BottomSheet
      title="Edit note"
      onClose={onClose}
      busy={busy}
      actions={
        <MainButton
          disabled={busy || !text.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              onSaved(await api.editNote(note.id, { note: text }));
            } catch (e) {
              setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "The note could not be saved. Please try again."));
            }
            setBusy(false);
          }}
        >
          {busy ? "Saving…" : "Save"}
        </MainButton>
      }
    >
      <label className="block font-body text-sm text-title">
        Your note
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={4000} className="mt-1 block w-full rounded-xl border-2 border-chip p-3 font-body text-[15px]" />
      </label>
      {err && <div className="mt-3"><ErrorBox error={err} /></div>}
    </BottomSheet>
  );
}

/** Concept names for the "From:" line (each concept fetched once, kept offline). */
function useConceptNames(ids: string[]): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});
  const key = Array.from(new Set(ids)).sort().join(",");
  useEffect(() => {
    let live = true;
    for (const id of key ? key.split(",") : []) {
      withOffline(`concept.${id}`, () => api.concept(id))
        .then((c) => live && setNames((m) => (m[id] ? m : { ...m, [id]: c.name })))
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [key]);
  return names;
}
