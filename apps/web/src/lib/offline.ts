/**
 * Offline copies kept on this device: opened lessons and saved notes, so they stay readable without internet.
 * (The service worker never caches API responses; these copies live in localStorage.)
 */
const P = "studytwin.offline.";
export function keep<T>(key: string, value: T): void {
  try {
    localStorage.setItem(P + key, JSON.stringify({ at: Date.now(), value }));
  } catch {}
}
export function kept<T>(key: string): { at: number; value: T } | null {
  try {
    const raw = localStorage.getItem(P + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
/** Load from the API; keep a copy; if offline or the server is unreachable, fall back to the kept copy. */
export async function withOffline<T>(key: string, load: () => Promise<T>): Promise<T & { offlineCopyAt?: number }> {
  try {
    const v = await load();
    keep(key, v);
    return v as T & { offlineCopyAt?: number };
  } catch (e) {
    const c = kept<T>(key);
    if (c && (e as { code?: string }).code === "offline") return { ...(c.value as object), offlineCopyAt: c.at } as T & { offlineCopyAt?: number };
    throw e;
  }
}
