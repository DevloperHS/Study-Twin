// Notes the books ask the app to keep, from what a student does on a page: a selection added with the + tooltip,
// a word or line sent to the Lens (kept as a doubt), and a page read for a while (kept as a reading note).
// The book only sends its own page title or the words the student chose; the app owns sign-in and the notes API.
import { api } from "@/src/lib/api";

export const BOOK_NOTE_KINDS = ["add", "lens", "page"] as const;
export type BookNoteKind = (typeof BOOK_NOTE_KINDS)[number];
export type BookNote = { id: number; kind: BookNoteKind; page: number; text: string; title: string; secs: number; formula: boolean };
export type SaveResult = { ok: boolean; dup?: boolean };

const BOOK = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** A message from a book becomes zero or more note requests. Anything that does not fit is dropped. */
export function toBookNotes(data: unknown): BookNote[] {
  if (!isObj(data) || data.source !== "studytwin-notes" || typeof data.book !== "string" || !BOOK.test(data.book) || !Array.isArray(data.notes)) return [];
  const out: BookNote[] = [];
  for (const n of data.notes.slice(0, 5)) {
    if (!isObj(n)) continue;
    const { id, kind, page, text, title, secs, formula } = n;
    if (!Number.isInteger(id) || (id as number) < 0 || (id as number) > 1e9) continue;
    if (!(BOOK_NOTE_KINDS as readonly unknown[]).includes(kind)) continue;
    if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > 999) continue;
    if (typeof text !== "string" || !text.trim()) continue;
    out.push({
      id: id as number,
      kind: kind as BookNoteKind,
      page: page as number,
      text: text.replace(/\s+/g, " ").trim().slice(0, 600),
      title: typeof title === "string" ? title.replace(/\s+/g, " ").trim().slice(0, 120) : "",
      secs: Number.isInteger(secs) && (secs as number) > 0 ? Math.min(1800, secs as number) : 0,
      formula: formula === true,
    });
  }
  return out;
}

const SEEN_KEY = "studytwin.booknotes";
const SEEN_MAX = 300;
const store = (): Storage | undefined => {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
};
const seenList = (s: Storage | undefined): string[] => {
  try {
    const v = JSON.parse(s?.getItem(SEEN_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Same book, page, kind and words the same day: kept once, so a double tap or a re-read never makes a copy. */
function keyOf(book: string, n: BookNote, today: string): string {
  return [n.kind, book, n.page, n.text.slice(0, 80).toLowerCase(), n.kind === "page" ? today : ""].join("|");
}

const mins = (s: number) => (s >= 90 ? `${Math.round(s / 60)} min` : `${s} s`);

/** The note as the notes API takes it. */
export function toNoteBody(n: BookNote, book: string, sessionId: string | null) {
  const where = `${n.title || book} · page ${n.page}`;
  return {
    text: n.text,
    note: n.kind === "page" && n.secs ? `${where} · read for ${mins(n.secs)}` : where,
    // A Lens question is a doubt (a formula too); a chosen formula is kept as a formula note.
    kind: n.kind === "lens" ? ("doubt" as const) : n.formula ? ("formula" as const) : ("explanation" as const),
    source: "tap" as const,
    session_id: sessionId,
  };
}

async function runningSession(): Promise<string | null> {
  try {
    return (await api.currentSession()).session?.id ?? null;
  } catch {
    return null;
  }
}

/** Saves one note request. Never throws: the book is told whether it worked. */
export async function saveBookNote(n: BookNote, book: string, now: Date = new Date()): Promise<SaveResult> {
  const s = store();
  const key = keyOf(book, n, now.toISOString().slice(0, 10));
  const seen = seenList(s);
  if (seen.includes(key)) return { ok: true, dup: true };
  try {
    await api.addNote(toNoteBody(n, book, await runningSession()));
  } catch {
    return { ok: false };
  }
  try {
    s?.setItem(SEEN_KEY, JSON.stringify([...seen, key].slice(-SEEN_MAX)));
  } catch {}
  return { ok: true };
}
