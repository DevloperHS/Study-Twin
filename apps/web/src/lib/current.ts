/** The one subject that is open (PRD: one subject at a time). Kept on this device; the API keeps the student's subject list. */
import { useSyncExternalStore } from "react";
import { SUBJECTS, type Subject, type SubjectId } from "@/lib/subjects";

const KEY = "studytwin.subject";

export function currentSubject(): Subject {
  try {
    const id = localStorage.getItem(KEY) as SubjectId | null;
    const s = SUBJECTS.find((x) => x.id === id);
    if (s) return s;
  } catch {}
  return SUBJECTS[0];
}

export function setCurrentSubject(id: SubjectId): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {}
}

/** React hook: the open subject, or null during server rendering. */
const noop = () => () => {};
export function useCurrentSubject(): Subject | null {
  const id = useSyncExternalStore(noop, () => currentSubject().id, () => null);
  return id ? SUBJECTS.find((s) => s.id === id) ?? null : null;
}
