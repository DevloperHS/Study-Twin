// The server clock decides. The client only counts down between server reads.

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

type Reading = { remaining_seconds: number; status: string };

/** Seconds left at `now`, given a server reading received at `receivedAt` (both in ms). */
export function remainingNow(view: Reading, receivedAt: number, now: number): number {
  if (view.status !== "active") return Math.max(0, view.remaining_seconds);
  return Math.max(0, Math.round(view.remaining_seconds - (now - receivedAt) / 1000));
}
