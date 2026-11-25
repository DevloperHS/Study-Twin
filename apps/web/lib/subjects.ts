/**
 * The four subjects. `id` is the exact value the API accepts on PUT /api/v1/subjects
 * (apps/api/identity_consent/schemas.py: "Physics", "Chemistry", "Maths", "Biology").
 * `label` is what the student sees.
 */
export const SUBJECT_IDS = ["Physics", "Chemistry", "Maths", "Biology"] as const;
export type SubjectId = (typeof SUBJECT_IDS)[number];

export type Subject = { id: SubjectId; label: string; exams: string };

export const SUBJECTS: readonly Subject[] = [
  { id: "Physics", label: "Physics", exams: "JEE · NEET" },
  { id: "Chemistry", label: "Chemistry", exams: "JEE · NEET" },
  { id: "Maths", label: "Mathematics", exams: "JEE" },
  { id: "Biology", label: "Biology", exams: "NEET" },
];

/** Keeps the API order and drops anything that is not a known subject. */
export function normaliseSubjects(values: readonly string[]): SubjectId[] {
  return SUBJECT_IDS.filter((id) => values.includes(id));
}

/** The picked subjects travel to the next onboarding step in sessionStorage (not sensitive). */
export const PICKED_SUBJECTS_KEY = "studytwin.onboarding.subjects";

export function savePickedSubjects(ids: readonly SubjectId[]): void {
  try {
    sessionStorage.setItem(PICKED_SUBJECTS_KEY, JSON.stringify(ids));
  } catch {
    // Private mode or storage blocked: the next step asks again.
  }
}

export function readPickedSubjects(): SubjectId[] {
  try {
    const raw = sessionStorage.getItem(PICKED_SUBJECTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? normaliseSubjects(parsed.filter((v) => typeof v === "string")) : [];
  } catch {
    return [];
  }
}
