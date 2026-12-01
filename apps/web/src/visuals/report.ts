"use client";
// What the student did with a widget, sent as a learning signal (widget_interacted). Signals only: they never
// change a score or a state. Quick repeated actions (a slider drag) are summed into one event with a count.
import { sendEvent } from "@/src/lib/api";

export type Action = "changed_param" | "stepped" | "rotated" | "reset" | "finished";

export class Counter {
  private counts = new Map<Action, number>();
  add(a: Action): void {
    this.counts.set(a, (this.counts.get(a) ?? 0) + 1);
  }
  flush(): { action: Action; count: number }[] {
    const out = [...this.counts].map(([action, count]) => ({ action, count: Math.min(100_000, count) }));
    this.counts.clear();
    return out;
  }
}

export type Reporter = { report: (a: Action) => void; /** Sends what is pending and stops listening. */ dispose: () => void };

/** Sent after 1.5 s of quiet, when the page is hidden, and when the widget goes away. */
export function createReporter(widgetId: string, blockId: string, conceptId?: string, send: typeof sendEvent = sendEvent): Reporter {
  const counter = new Counter();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    for (const e of counter.flush())
      send({ type: "widget_interacted", concept_id: conceptId ?? null, details: { widget: widgetId, block_id: blockId, action: e.action, count: e.count } });
  };
  const onHide = () => document.visibilityState === "hidden" && flush();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onHide);
  return {
    report: (a) => {
      counter.add(a);
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, 1500);
    },
    dispose: () => {
      if (timer) clearTimeout(timer);
      flush();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onHide);
    },
  };
}
