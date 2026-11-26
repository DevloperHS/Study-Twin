// The last study session started on this device. Refreshers are counted per study session, and the lesson may be opened
// after the timer has ended. Device-local convenience, not personal data.
const KEY = "st.sessionId";

export function rememberSession(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private mode: refreshers then need a running session */
  }
}

export function storedSession(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
