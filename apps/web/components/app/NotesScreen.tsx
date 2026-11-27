"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { useCurrentSubject } from "@/src/lib/current";
import { withOffline } from "@/src/lib/offline";
import { useLoad } from "@/src/lib/useLoad";
import { Card, Chip, Confirm, Empty, ErrorBox, Loading, Muted, OfflineNote, Screen, Section, SecondaryButton } from "./ui";

type Notes = S["NoteList"] & { offlineCopyAt?: number };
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

  const [q, setQ] = useState("");
  const [type, setType] = useState<S["SearchResult"]["type"]>();
  const [onlySubject, setOnlySubject] = useState(true);
  const [found, setFound] = useState<{ data?: S["SearchResponse"]; error?: ApiError; busy?: boolean }>({});
  const [edit, setEdit] = useState<S["NoteOut"] | null>(null);
  const [del, setDel] = useState<S["NoteOut"] | null>(null);
  const [busy, setBusy] = useState(false);

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (!q.trim()) return setFound({});
    setFound({ busy: true });
    try {
      setFound({ data: await api.search({ q: q.trim(), type, subject: onlySubject ? slug : undefined, chapter_id: chapterId }) });
    } catch (error) {
      setFound({ error: error as ApiError });
    }
  }

  return (
    <Screen title="Notes and search" back="/home">
      <form onSubmit={search} role="search" className="mb-3 flex gap-2">
        <label className="sr-only" htmlFor="q">Search</label>
        <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={200} placeholder="Search notes and lessons" className="min-h-12 min-w-0 flex-1 rounded-[24px] border-2 border-chip px-4 font-body text-[15px]" />
        <button type="submit" className="min-h-12 shrink-0 cursor-pointer rounded-[24px] border-0 bg-brand px-5 font-display text-base font-medium text-white">Search</button>
      </form>
      <div role="group" aria-label="Type" className="mb-2 flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((t) => (
          <Chip key={t.label} className="shrink-0" on={type === t.v} onClick={() => setType(t.v)}>{t.label}</Chip>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {slug && <Chip on={onlySubject} onClick={() => setOnlySubject((v) => !v)}>Only {subject?.label}</Chip>}
        {chapters.data && chapters.data.chapters.length > 0 && (
          <label className="flex min-h-11 items-center gap-2 font-body text-sm text-title">
            <span className="sr-only">Chapter</span>
            <select value={chapterId || ""} onChange={(e) => setChapterId(e.target.value || undefined)} className="min-h-11 max-w-[220px] rounded-full border-2 border-chip bg-white px-3 font-body text-sm">
              <option value="">All chapters</option>
              {chapters.data.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
        )}
      </div>

      {(found.busy || found.data || found.error) && (
        <Section title="Search results" action={<button type="button" onClick={() => setFound({})} className="min-h-11 cursor-pointer border-0 bg-transparent font-display text-sm text-brand">Clear</button>}>
          <OfflineNote what="Search" />
          {found.busy && <Loading label="Searching…" />}
          {found.error && <ErrorBox error={found.error} retry={search} />}
          {found.data?.notice && <Muted>{found.data.notice}</Muted>}
          {found.data && !found.data.results?.length && <Empty title="Nothing found">Try other words.</Empty>}
          {found.data?.results?.map((r) => <Result key={`${r.type}-${r.id}`} r={r} />)}
        </Section>
      )}

      <Section title="My notes">
        {notes.data?.offlineCopyAt && <p role="status" className="rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">{"You're offline."} These are the notes saved on this phone.</p>}
        {notes.loading && <Loading />}
        {notes.error && <ErrorBox error={notes.error} retry={notes.reload} />}
        {notes.data && notes.data.notes.length === 0 && <Empty title="No notes yet">In a lesson, tap a word and choose “Save as note”.</Empty>}
        {notes.data?.notes.map((n) => (
          <Card key={n.id}>
            <p className="font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">{n.kind}</p>
            <p className="mt-1 font-serif text-[15px] text-title">“{n.text}”</p>
            <p className="mt-2 font-body text-sm leading-5 whitespace-pre-line text-title">{n.note}</p>
            {n.concept_id && (
              <Link href={`/learn/concept/${n.concept_id}${n.source_block_id ? `#b-${n.source_block_id}` : ""}`} className="mt-2 inline-flex min-h-11 items-center font-body text-sm text-brand underline">
                From: {names[n.concept_id] || "the lesson"}
              </Link>
            )}
            <div className="mt-2 flex gap-2">
              <Chip onClick={() => setEdit(n)}>Edit</Chip>
              <Chip onClick={() => setDel(n)}>Delete</Chip>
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
            setEdit(null);
          }}
        />
      )}
      <Confirm
        open={!!del}
        title="Delete this note?"
        body="It is removed from your notes for good."
        confirm="Delete note"
        busy={busy}
        onClose={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          setBusy(true);
          try {
            await api.deleteNote(del.id);
            if (notes.data) notes.setData({ ...notes.data, notes: notes.data.notes.filter((x) => x.id !== del.id) });
            setDel(null);
          } catch (e) {
            alert((e as ApiError).message);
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
  return href === "#" ? <Card>{body}</Card> : <Link href={href} className="block rounded-3xl border-2 border-chip bg-white p-4">{body}</Link>;
}

function EditNote({ note, onClose, onSaved }: { note: S["NoteOut"]; onClose: () => void; onSaved: (n: S["NoteOut"]) => void }) {
  const [text, setText] = useState(note.note);
  const [err, setErr] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="edit-title" className="w-full max-w-[390px] rounded-t-3xl bg-white p-5 pb-[max(20px,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <h2 id="edit-title" className="font-display text-lg font-bold text-title">Edit note</h2>
        <label className="mt-3 block font-body text-sm text-title">
          Your note
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} maxLength={4000} className="mt-1 block w-full rounded-xl border-2 border-chip p-3 font-body text-[15px]" />
        </label>
        {err && <div className="mt-3"><ErrorBox error={err} /></div>}
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={busy || !text.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                onSaved(await api.editNote(note.id, { note: text }));
              } catch (e) {
                setErr(e as ApiError);
              }
              setBusy(false);
            }}
            className="min-h-12 w-full cursor-pointer rounded-[24px] border-0 bg-brand font-display text-base font-medium text-white disabled:opacity-45"
          >
            {busy ? "Saving…" : "Save"}
          </button>
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
        </div>
      </div>
    </div>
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
