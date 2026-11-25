/** Shared shape of the per-subject topic lists in this folder. */

/** A shortcut into a book-style notes page, e.g. "Voids" -> page 6. */
export type NotesSection = { label: string; page: number };

export type TopicNotes =
  /**
   * Opens in the app's Reader screen at /reader/<topic id>, which shows `src` in an iframe.
   * `src` is a page under public/notes (preferred) or an external URL; for an external URL the
   * Reader also offers "Open in new tab", because many sites (claude.ai included) refuse to be framed.
   */
  | { status: "reader"; buttonLabel: string; src: string; sections?: readonly NotesSection[] }
  /** Notes are not written yet: show "Coming soon". `what` says which notes. */
  | { status: "coming-soon"; what: string };

export type Topic = {
  /** Stable, unique across all subjects, kebab-case. Also the Reader URL: /reader/<id>. */
  id: string;
  title: string;
  /** Where the topic is in the syllabus, e.g. "NCERT Class 12" or "NCERT Class 12, Unit 1". */
  source: string;
  /** NCERT chapter name, when it differs from the title. */
  chapter?: string;
  notes: TopicNotes;
};
