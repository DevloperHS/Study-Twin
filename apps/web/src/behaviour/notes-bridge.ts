// Receives what the notes books report about a page (time on page, slider releases, 3D drags, taps, explain opens)
// and sends it as notes_activity learning signals. Signals only: never a score, never a verdict. The signals are
// counts and page numbers, so nothing typed, selected or positioned reaches them. Separately, a book may ask to keep
// a note (the words the student chose to add or send to the Lens, or a page title): book-notes.ts validates and saves it.
import type { components } from "@/src/lib/api-types";
import { toBookNotes, type BookNote, type SaveResult } from "./book-notes";

type NotesEvent = components["schemas"]["NotesActivity"];

export const NOTES_ACTIONS = ["page_viewed", "slider_moved", "rotated", "tapped", "lens_opened"] as const;
const MAX_PAGE_SECONDS = 1800;
const MAX_COUNT = 100_000;
const BOOK = /^[a-z0-9][a-z0-9._-]{0,79}$/;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** A message from a book becomes zero or more events. Anything that does not fit the server's shape is dropped. */
export function toNotesEvents(data: unknown): NotesEvent[] {
  if (!isObj(data) || data.source !== "studytwin-notes" || typeof data.book !== "string" || !BOOK.test(data.book) || !Array.isArray(data.events)) return [];
  const out: NotesEvent[] = [];
  for (const e of data.events) {
    if (!isObj(e)) continue;
    const { page, action, count } = e;
    if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > 999) continue;
    if (!(NOTES_ACTIONS as readonly unknown[]).includes(action)) continue;
    if (!Number.isInteger(count) || (count as number) < 1) continue;
    const limit = action === "page_viewed" ? MAX_PAGE_SECONDS : MAX_COUNT;
    out.push({ type: "notes_activity", details: { book: data.book, page: page as number, action: action as string, count: Math.min(limit, count as number) } });
  }
  return out;
}

/** Listens for book messages from the book's own frame, on this origin only. Returns a function that stops listening. */
export function attachNotesBridge(
  win: Window,
  frame: () => Window | null | undefined,
  origin: string,
  send: (e: NotesEvent) => void,
  conceptId?: string,
  onNote?: (note: BookNote, book: string) => Promise<SaveResult>,
): () => void {
  const onMessage = (ev: Event) => {
    const m = ev as MessageEvent;
    if (m.origin !== origin) return;
    const f = frame();
    if (!f || m.source !== f) return;
    for (const e of toNotesEvents(m.data)) send(conceptId ? { ...e, concept_id: conceptId } : e);
    if (!onNote) return;
    const book = (m.data as { book?: string } | null)?.book ?? "";
    for (const n of toBookNotes(m.data)) {
      // The book hears back whether its note was kept (the + tooltip and the Lens show it).
      void onNote(n, book).then((r) => {
        if (n.id > 0) f.postMessage({ source: "studytwin-app", type: "note-result", id: n.id, ok: r.ok, dup: !!r.dup }, origin);
      });
    }
  };
  win.addEventListener("message", onMessage);
  return () => win.removeEventListener("message", onMessage);
}
