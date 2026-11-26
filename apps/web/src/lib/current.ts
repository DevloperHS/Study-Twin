/** The one subject that is open (PRD: one subject at a time). Kept on this device; the API keeps the student's subject list. */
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
