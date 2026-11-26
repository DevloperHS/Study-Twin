import type { ComponentType } from "react";
import type { WidgetId } from "./schemas";
import type { WidgetProps } from "./types";

type Loader = () => Promise<{ default: ComponentType<WidgetProps<never>> }>;

/** Each widget is its own chunk (dynamic import), loaded only when its block is on screen. Never part of the first-screen bundle. */
export const WIDGET_LOADERS: Record<WidgetId, Loader> = {
  "core.concept-map": () => import("./concept-map/Widget") as unknown as ReturnType<Loader>,
  "maths.tangent-explorer": () => import("./tangent-explorer/Widget") as unknown as ReturnType<Loader>,
  "maths.chain-rule-viewer": () => import("./chain-rule-viewer/Widget") as unknown as ReturnType<Loader>,
  "physics.field-viewer": () => import("./field-viewer/Widget") as unknown as ReturnType<Loader>,
  "chem.molecule-viewer": () => import("./molecule-viewer/Widget") as unknown as ReturnType<Loader>,
  "bio.step-animation": () => import("./step-animation/Widget") as unknown as ReturnType<Loader>,
};
