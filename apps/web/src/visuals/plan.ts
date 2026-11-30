// The personalisation plan from GET /api/v1/visuals/blocks/{id}/plan. Code on the server picks it from the learner model;
// the AI never does. The API sends: variant (small_steps | standard | short), start (null or parameter overrides),
// pace (slow | normal | fast), steps_on, reason. Here pace becomes a speed factor and `start` becomes `overrides`.
export type Plan = { variant: string; overrides: Record<string, unknown> | null; pace: number; steps_on: boolean; reason: string };

export const DEFAULT_PLAN: Plan = { variant: "standard", overrides: null, pace: 1, steps_on: false, reason: "" };

export const PACE: Record<string, number> = { slow: 0.5, normal: 1, fast: 1.5 };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Anything that comes from the network is clamped, never trusted. */
export function parsePlan(raw: unknown): Plan {
  if (!isObject(raw)) return DEFAULT_PLAN;
  const variant = typeof raw.variant === "string" && /^[a-z0-9_]{1,24}$/.test(raw.variant) ? raw.variant : DEFAULT_PLAN.variant;
  const entries = isObject(raw.start) ? Object.entries(raw.start).slice(0, 12) : [];
  const overrides = isObject(raw.start) ? Object.fromEntries(entries) : null;
  const pace = typeof raw.pace === "string" && Object.prototype.hasOwnProperty.call(PACE, raw.pace) ? PACE[raw.pace] : 1;
  const reason = typeof raw.reason === "string" ? raw.reason.slice(0, 400) : "";
  return { variant, overrides, pace, steps_on: raw.steps_on === true, reason };
}

/** The block's own parameters with the plan's starting case merged over them. The caller checks the result against the schema. */
export function mergeParams(params: unknown, overrides: Plan["overrides"]): unknown {
  return overrides && isObject(params) ? { ...params, ...overrides } : params;
}
