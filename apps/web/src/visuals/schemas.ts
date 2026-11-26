import { chainRuleSchema } from "./chain-rule-viewer/schema";
import { conceptMapSchema } from "./concept-map/schema";
import { fieldSchema } from "./field-viewer/schema";
import { moleculeSchema } from "./molecule-viewer/schema";
import { stepAnimationSchema } from "./step-animation/schema";
import { tangentSchema } from "./tangent-explorer/schema";
import type { Schema } from "./validate";

export const WIDGET_IDS = [
  "core.concept-map",
  "maths.tangent-explorer",
  "maths.chain-rule-viewer",
  "physics.field-viewer",
  "chem.molecule-viewer",
  "bio.step-animation",
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

/** One params schema per widget. The same objects are written to content/schema/widgets/<id>.params.schema.json. */
export const WIDGET_SCHEMAS: Record<WidgetId, Schema> = {
  "core.concept-map": conceptMapSchema,
  "maths.tangent-explorer": tangentSchema,
  "maths.chain-rule-viewer": chainRuleSchema,
  "physics.field-viewer": fieldSchema,
  "chem.molecule-viewer": moleculeSchema,
  "bio.step-animation": stepAnimationSchema,
};

export function isWidgetId(id: unknown): id is WidgetId {
  return typeof id === "string" && (WIDGET_IDS as readonly string[]).includes(id);
}
