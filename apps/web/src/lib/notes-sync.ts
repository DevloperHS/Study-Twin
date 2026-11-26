"use client";
// Notes: the device copy is the one the student reads offline; POST /notes (search component) keeps the server copy.
import { ApiFailure, apiFetch } from "@/lib/api";
import { addFromServer, markSynced, pendingNotes, type NoteSource } from "@/lib/notes-store";

export type SyncResult = { sent: number; waiting: number; unavailable: boolean };

type ServerNote = {
  id: string;
  source_block_id: string | null;
  concept_id: string | null;
  kind: string;
  text: string;
  created_at: string;
};

// The API validates `kind` as explanation, formula, example or diagram.
const KIND: Record<NoteSource, string> = {
  explanation: "explanation",
  formula: "formula",
  example: "example",
  diagram: "diagram",
  line: "explanation",
};

const LOCAL_SOURCE: Record<string, NoteSource> = {
  explanation: "explanation",
  formula: "formula",
  example: "example",
  diagram: "diagram",
};

export async function syncNotes(): Promise<SyncResult> {
  const pending = await pendingNotes();
  let sent = 0;
  for (const n of pending) {
    try {
      const out = n.serverId
        ? await apiFetch<ServerNote>(`/api/v1/notes/${n.serverId}`, { method: "PATCH", body: { text: n.text } })
        : await apiFetch<ServerNote>("/api/v1/notes", {
            method: "POST",
            body: { text: n.text, kind: KIND[n.source], source_block_id: n.blockId, concept_id: n.conceptId },
          });
      await markSynced(n.id, out.id);
      sent += 1;
    } catch (e) {
      const unavailable = e instanceof ApiFailure && (e.status === 404 || e.status === 405);
      return { sent, waiting: pending.length - sent, unavailable };
    }
  }
  return { sent, waiting: 0, unavailable: false };
}

/** Bring notes saved on another device to this one, so they read offline too. Best effort. */
export async function pullNotes(): Promise<void> {
  try {
    const { notes } = await apiFetch<{ notes: ServerNote[] }>("/api/v1/notes");
    for (const n of notes) {
      await addFromServer({
        serverId: n.id,
        text: n.text,
        blockId: n.source_block_id ?? "",
        conceptId: n.concept_id ?? "",
        source: LOCAL_SOURCE[n.kind] ?? "explanation",
        createdAt: Date.parse(n.created_at),
      });
    }
  } catch {
    /* offline: the device copy is enough */
  }
}
