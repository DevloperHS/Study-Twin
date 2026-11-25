"use client";
// Sends notes saved on the device to the API. The device copy is the one the student reads offline.
import { ApiFailure, apiFetch } from "@/lib/api";
import { markSynced, pendingNotes } from "@/lib/notes-store";

export type SyncResult = { sent: number; waiting: number; unavailable: boolean };

type NoteOut = { id: string };

export async function syncNotes(): Promise<SyncResult> {
  const pending = await pendingNotes();
  let sent = 0;
  for (const n of pending) {
    try {
      const out = n.serverId
        ? await apiFetch<NoteOut>(`/api/v1/notes/${n.serverId}`, { method: "PATCH", body: { text: n.text } })
        : await apiFetch<NoteOut>("/api/v1/notes", {
            method: "POST",
            body: { text: n.text, block_id: n.blockId, concept_id: n.conceptId, source: n.source },
          });
      await markSynced(n.id, out.id ?? n.serverId ?? "");
      sent += 1;
    } catch (e) {
      // 404/405: the notes route is not deployed yet. Network: offline. Keep the note on the device either way.
      const unavailable = e instanceof ApiFailure && (e.status === 404 || e.status === 405);
      return { sent, waiting: pending.length - sent, unavailable };
    }
  }
  return { sent, waiting: 0, unavailable: false };
}
