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

/** Returns the function a widget calls on each interaction. Sent after 1.5 s of quiet, and when the page hides. */
export function createReporter(widgetId: string, blockId: string | null): (a: Action) => void {
  const counter = new Counter();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const send = () => {
    timer = null;
    if (!blockId) {
      counter.flush();
      return;
    }
    for (const e of counter.flush()) {
      recordSignal({ type: "widget_interacted", details: { widget: widgetId, block_id: blockId, action: e.action, count: e.count } });
    }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && send());
  return (a) => {
    counter.add(a);
    if (timer) clearTimeout(timer);
    timer = setTimeout(send, 1500);
  };
}
