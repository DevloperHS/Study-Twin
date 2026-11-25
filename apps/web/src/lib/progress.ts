// Where the student was last reading. Device-local convenience for the Continue card.
export type LastLesson = { conceptId: string; name: string };

const KEY = "st.lastLesson";

export function rememberLesson(l: LastLesson): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* private mode */
  }
}

export function lastLesson(): LastLesson | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<LastLesson>;
    return typeof v.conceptId === "string" && typeof v.name === "string" ? { conceptId: v.conceptId, name: v.name } : null;
  } catch {
    return null;
  }
}
