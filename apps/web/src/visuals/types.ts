import type { Action } from "./report";
import type { Plan } from "./plan";

/** What every widget component receives. params are already checked against the widget's schema. */
export type WidgetProps<P> = {
  params: P;
  plan: Plan;
  /** Reduce motion is on: no autoplay, offer Step. */
  reducedMotion: boolean;
  onInteract: (action: Action) => void;
  /** Plain-text description of what the widget shows (also read by screen readers). */
  description: string;
  /** Optional data some widgets need (the concept map). Shape is checked by the widget. */
  data?: unknown;
};

/** An interactive lesson block as the content gives it. */
export type InteractiveBlockData = {
  id: string;
  /** The concept the block belongs to, sent with the widget_interacted signal when known. */
  conceptId?: string;
  kind: "interactive";
  widget: string;
  params: unknown;
  caption: string;
  description: string;
  fallback: { steps: string[]; image_ref?: string | null };
};
