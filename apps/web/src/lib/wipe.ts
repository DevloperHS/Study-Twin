/**
 * Leaves nothing of the student on this device: offline copies of lessons and notes, settings, the
 * anonymous session, and every service-worker cache. Used by "Sign out of this phone" and "Delete my data",
 * so the next person on a shared phone or browser starts empty.
 */
export async function wipeDevice(): Promise<void> {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {}
  try {
    if (typeof caches !== "undefined") await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch {}
}
