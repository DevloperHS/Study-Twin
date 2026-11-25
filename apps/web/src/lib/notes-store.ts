// Notes live in IndexedDB first, so saved notes read with no internet (PRD 2.12). They are sent to the
// API when it is reachable (see notes-sync).
import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export type NoteSource = "explanation" | "formula" | "example" | "line" | "diagram";

export type Note = {
  id: string;
  text: string;
  blockId: string;
  conceptId: string;
  source: NoteSource;
  createdAt: number;
  updatedAt: number;
  synced: boolean;
  serverId?: string;
};

interface Schema extends DBSchema {
  notes: { key: string; value: Note; indexes: { "by-created": number } };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>("studytwin-notes", 1, {
    upgrade(d) {
      d.createObjectStore("notes", { keyPath: "id" }).createIndex("by-created", "createdAt");
    },
  });
  return dbPromise;
}

type NewNote = Pick<Note, "text" | "blockId" | "conceptId" | "source">;

export async function saveNote(input: NewNote): Promise<Note> {
  const text = input.text.trim();
  if (!text) throw new Error("A note cannot be empty.");
  const now = Date.now();
  const note: Note = { ...input, text, id: crypto.randomUUID(), createdAt: now, updatedAt: now, synced: false };
  await (await db()).put("notes", note);
  return note;
}

export async function listNotes(): Promise<Note[]> {
  const all = await (await db()).getAllFromIndex("notes", "by-created");
  return all.reverse();
}

export async function pendingNotes(): Promise<Note[]> {
  return (await listNotes()).filter((n) => !n.synced);
}

export async function updateNote(id: string, text: string): Promise<Note> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("A note cannot be empty.");
  const d = await db();
  const note = await d.get("notes", id);
  if (!note) throw new Error("Note not found.");
  const next = { ...note, text: trimmed, updatedAt: Date.now(), synced: false };
  await d.put("notes", next);
  return next;
}

export async function markSynced(id: string, serverId: string): Promise<void> {
  const d = await db();
  const note = await d.get("notes", id);
  if (note) await d.put("notes", { ...note, synced: true, serverId });
}

type ServerNote = Pick<Note, "text" | "blockId" | "conceptId" | "source" | "createdAt"> & { serverId: string };

/** Copy a note that lives on the server to this device, once. A local edit still waiting to be sent wins. */
export async function addFromServer(n: ServerNote): Promise<void> {
  const d = await db();
  const known = (await d.getAll("notes")).some((x) => x.serverId === n.serverId);
  if (known) return;
  await d.put("notes", { ...n, id: crypto.randomUUID(), updatedAt: n.createdAt, synced: true });
}

export async function clearNotes(): Promise<void> {
  await (await db()).clear("notes");
}
