"use client";
// Reports what the student did with a widget as a learning signal (widget_interacted).
// Signals only: they never change a score or a state. Many quick actions (a slider drag) are summed into one event.
import { recordSignal } from "@/lib/events";

export type Action = "changed_param" | "stepped" | "rotated" | "reset" | "finished";

export class Counter {
  private counts = new Map<Action, number>();
  add(a: Action): void {
    this.counts.set(a, (this.counts.get(a) ?? 0) + 1);
  }
  flush(): { action: Action; count: number }[] {
    const out = [...this.counts].map(([action, count]) => ({ action, count }));
    this.counts.clear();
    return out;
  }
}

export type Reporter = { report: (a: Action) => void; /** Sends what is pending and stops listening. Call when the widget goes away. */ dispose: () => void };

/** Sent after 1.5 s of quiet, when the page hides, and when the widget goes away. */
export function createReporter(widgetId: string, blockId: string | null): Reporter {
  const counter = new Counter();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const send = () => {
    timer = null;
    const events = counter.flush();
    if (!blockId) return;
    for (const e of events) {
      recordSignal({ type: "widget_interacted", details: { widget: widgetId, block_id: blockId, action: e.action, count: e.count } });
    }
  };
  const onHide = () => document.visibilityState === "hidden" && send();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onHide);
  return {
    report: (a) => {
      counter.add(a);
      if (timer) clearTimeout(timer);
      timer = setTimeout(send, 1500);
    },
    dispose: () => {
      if (timer) clearTimeout(timer);
      send();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onHide);
    },
  };
}
