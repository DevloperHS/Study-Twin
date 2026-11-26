// The personalisation plan. Code on the server picks it from the learner model; the AI never does.
// A widget only reads it: variant, start (index of the starting example), pace (animation speed, 1 = normal), steps_on, reason.
export type Plan = { variant: string; start: number; pace: number; steps_on: boolean; reason: string };

export const DEFAULT_PLAN: Plan = { variant: "default", start: 0, pace: 1, steps_on: false, reason: "" };

export const MIN_PACE = 0.25;
export const MAX_PACE = 2;

/** Anything that comes from the network is clamped, never trusted. */
export function parsePlan(raw: unknown): Plan {
  if (typeof raw !== "object" || raw === null) return DEFAULT_PLAN;
  const r = raw as Record<string, unknown>;
  const variant = typeof r.variant === "string" && /^[a-z0-9_]{1,24}$/.test(r.variant) ? r.variant : DEFAULT_PLAN.variant;
  const start = typeof r.start === "number" && Number.isFinite(r.start) ? Math.min(9, Math.max(0, Math.floor(r.start))) : 0;
  const pace = typeof r.pace === "number" && Number.isFinite(r.pace) ? Math.min(MAX_PACE, Math.max(MIN_PACE, r.pace)) : 1;
  const reason = typeof r.reason === "string" ? r.reason.slice(0, 400) : "";
  return { variant, start, pace, steps_on: r.steps_on === true, reason };
}
