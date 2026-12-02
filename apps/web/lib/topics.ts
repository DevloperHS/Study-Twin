import { CHEMISTRY_TOPICS } from "@/src/data/chemistry-topics";
import { MATHS_TOPICS } from "@/src/data/maths-topics";
import { PHYSICS_TOPICS, type Topic } from "@/src/data/physics-topics";
import { SUBJECTS, type Subject, type SubjectId } from "./subjects";

/** Topics per subject. A subject with no entry shows "Topics coming soon". */
const TOPICS_BY_SUBJECT: Partial<Record<SubjectId, readonly Topic[]>> = {
  Physics: PHYSICS_TOPICS,
  Chemistry: CHEMISTRY_TOPICS,
  Maths: MATHS_TOPICS,
};

export function topicsFor(id: SubjectId): readonly Topic[] {
  return TOPICS_BY_SUBJECT[id] ?? [];
}

export type ReaderEntry = { subject: Subject; topic: Topic; src: string };

/** Every topic whose notes open in the Reader, in subject order. */
export function readerEntries(): ReaderEntry[] {
  return SUBJECTS.flatMap((subject) =>
    topicsFor(subject.id).flatMap((topic) =>
      topic.notes.status === "reader" ? [{ subject, topic, src: topic.notes.src }] : [],
    ),
  );
}

export function readerEntry(slug: string): ReaderEntry | undefined {
  return readerEntries().find((e) => e.topic.id === slug);
}

/** /reader/<slug>, optionally opening a page of a book-style notes file (?page=6). */
export function readerHref(slug: string, page?: number): string {
  return page ? `/reader/${slug}?page=${page}` : `/reader/${slug}`;
}

/** The iframe URL: `?page=6` becomes `#page6`. Anything that is not a whole number >= 1 is ignored. */
export function notesUrl(src: string, page?: string | null): string {
  const n = page && /^\d{1,3}$/.test(page) ? Number(page) : 0;
  return n >= 1 ? `${src.split("#")[0]}#page${n}` : src;
}

export function isExternal(src: string): boolean {
  return /^https?:\/\//i.test(src);
}
