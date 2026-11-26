"use client";
// Client signals only (events_audit accepts lesson_block_opened, text_selected, refresher_shown from the client).
// Batched, with an idempotency key so a retry never duplicates. A failure is dropped: signals are not worth a blank screen.
import { apiFetch } from "@/lib/api";

type Signal = { type: "lesson_block_opened" | "text_selected" | "widget_interacted"; concept_id?: string; details?: Record<string, string | number | boolean | null> };

let queue: Signal[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush(): Promise<void> {
  timer = null;
  const events = queue.splice(0, 50);
  if (events.length === 0) return;
  if (queue.length > 0) timer = setTimeout(flush, 500);
  try {
    await apiFetch("/api/v1/events", { method: "POST", body: { idempotency_key: crypto.randomUUID(), events } });
  } catch {
    /* offline or not allowed: drop the signal */
  }
}

export function recordSignal(signal: Signal): void {
  queue.push(signal);
  timer ??= setTimeout(flush, 800);
}
