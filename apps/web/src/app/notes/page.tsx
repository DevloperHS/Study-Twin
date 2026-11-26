"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { Screen } from "@/components/Screen";
import { listNotes, updateNote, type Note } from "@/lib/notes-store";
import { pullNotes, syncNotes } from "@/lib/notes-sync";

const SOURCE_LABEL: Record<Note["source"], string> = {
  explanation: "Explanation",
  formula: "Formula",
  example: "Example",
  line: "Line from a lesson",
  diagram: "Diagram",
};

function NoteRow({ note, onChange }: { note: Note; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="border-t border-line py-5" data-testid="note">
      <p className="m-0 text-sm text-muted">
        {SOURCE_LABEL[note.source]} · {note.synced ? "Saved" : "Saved on this device"}
      </p>
      {editing ? (
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await updateNote(note.id, text);
              setEditing(false);
              setError(null);
              onChange();
              void syncNotes().then(onChange);
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <label className="sr-only" htmlFor={`edit-${note.id}`}>
            Edit note
          </label>
          <textarea
            id={`edit-${note.id}`}
            value={text}
            rows={4}
            onChange={(e) => setText(e.target.value)}
            className="rounded-lg border border-black p-3 text-base"
          />
          {error ? <p role="alert" className="m-0 text-sm">{error}</p> : null}
          <div className="flex gap-2">
            <button type="submit" className="min-h-11 rounded-lg border border-black px-4 font-semibold">
              Save changes
            </button>
            <button
              type="button"
              className="min-h-11 px-4 font-medium text-muted"
              onClick={() => {
                setText(note.text);
                setEditing(false);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="mb-0 mt-1 whitespace-pre-line" data-testid="note-text">
            {note.text}
          </p>
          <div className="mt-1 flex gap-4">
            <button type="button" onClick={() => setEditing(true)} className="min-h-11 bg-transparent px-0 font-medium underline underline-offset-4">
              Edit
            </button>
            {note.conceptId ? (
              <Link href={`/lesson?c=${note.conceptId}`} className="inline-flex min-h-11 items-center font-medium text-muted underline underline-offset-4">
                Open the lesson
              </Link>
            ) : null}
          </div>
        </>
      )}
    </li>
  );
}

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const load = useCallback(() => {
    void listNotes().then(setNotes);
  }, []);

  useEffect(() => {
    load();
    void syncNotes().then(async (r) => {
      await pullNotes();
      load();
      if (r.waiting > 0) {
        setStatus(
          r.unavailable
            ? "Notes are saved on this device. Syncing to your account is not available yet."
            : "Some notes are waiting for internet to be saved to your account.",
        );
      }
    });
  }, [load]);

  return (
    <Screen title="Notes" needConsent={false} needSignIn={false}>
      {notes === null ? (
        <p role="status" className="text-muted">Loading your notes…</p>
      ) : notes.length === 0 ? (
        <p className="border-t border-line pt-4 text-muted" data-testid="notes-empty">
          No notes yet. Tap a word or formula in a lesson, then choose Save as a note.
        </p>
      ) : (
        <ul className="m-0 list-none p-0" aria-label="Your notes">
          {notes.map((n) => (
            <NoteRow key={n.id + n.updatedAt} note={n} onChange={load} />
          ))}
        </ul>
      )}
      {status ? (
        <p role="status" className="mt-4 text-sm text-muted">
          {status}
        </p>
      ) : null}
      <MainButton href="/">Back to studying</MainButton>
    </Screen>
  );
}
