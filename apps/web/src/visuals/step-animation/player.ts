// The play / pause / step / speed state machine of the step animations. Pure, so it is tested without a browser.
// pos runs from 0 to the number of steps. Step k is "in progress" while pos is between k and k + 1.
export const SPEEDS = [0.5, 1, 1.5, 2] as const;
export const STEP_SECONDS = 3; // at speed 1 one step takes 3 seconds
const END = 1e-6;

export type PlayerState = { pos: number; playing: boolean; speed: number; finished: boolean };
export type PlayerAction = { type: "play" } | { type: "pause" } | { type: "next" } | { type: "prev" } | { type: "restart" } | { type: "speed"; value: number } | { type: "tick"; seconds: number };

export const nearestSpeed = (pace: number) => SPEEDS.reduce((best, s) => (Math.abs(s - pace) < Math.abs(best - pace) ? s : best), SPEEDS[1] as number);

/** The step shown (c, counted from 0) and how far through it the animation is (t, 0 to 1). */
export function stepOf(pos: number, total: number): { c: number; t: number } {
  if (pos <= 0) return { c: 0, t: 0 };
  const c = Math.min(total - 1, Math.max(0, Math.ceil(pos - 1e-9) - 1));
  return { c, t: Math.min(1, Math.max(0, pos - c)) };
}

/** The position where step k has just finished. The first step is only an introduction, so it counts as the start. */
const complete = (k: number) => (k <= 0 ? 0 : k + 1 - END);

export function initPlayer(total: number, plan: { start: number; pace: number }, _reduced: boolean): PlayerState {
  const k = Math.min(total - 1, Math.max(0, Math.floor(plan.start)));
  return { pos: complete(k), playing: false, speed: nearestSpeed(plan.pace), finished: false };
}

export function reducePlayer(s: PlayerState, a: PlayerAction, total: number, reduced = false, startIndex = 0): PlayerState {
  const { c, t } = stepOf(s.pos, total);
  switch (a.type) {
    case "play":
      if (reduced) return s; // Reduce motion: nothing plays by itself, the student steps
      return { ...s, pos: s.pos >= total ? 0 : s.pos, playing: true, finished: false };
    case "pause":
      return { ...s, playing: false };
    case "tick": {
      if (!s.playing) return s;
      const pos = s.pos + (a.seconds * s.speed) / STEP_SECONDS;
      return pos >= total ? { ...s, pos: total, playing: false, finished: true } : { ...s, pos };
    }
    case "next": {
      const k = c === 0 ? 1 : t < 0.999 ? c : c + 1;
      const to = Math.min(total - 1, k);
      return { ...s, pos: complete(to), playing: false, finished: to === total - 1 };
    }
    case "prev":
      return { ...s, pos: complete(Math.max(0, c - 1)), playing: false, finished: false };
    case "speed":
      return { ...s, speed: a.value };
    case "restart":
      return { ...s, pos: complete(startIndex), playing: false, finished: false };
  }
}
