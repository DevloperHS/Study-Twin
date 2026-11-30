import { clearEvents } from "./api";

/**
 * Leaves nothing of the student on this device: queued learning signals, offline copies of lessons and notes,
 * settings, the anonymous session, and every service-worker cache. Used by "Sign out of this phone" and
 * "Delete my data", so the next person on a shared phone or browser starts empty.
 * Afterwards the service worker is asked to re-download the app shell (public pages only, nothing personal),
 * so the app still opens offline.
 */
export async function wipeDevice(): Promise<void> {
  clearEvents();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {}
  try {
    if (typeof caches !== "undefined") await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch {}
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "recache-shell" });
  } catch {}
}
