/**
 * Physics topics shown on /subjects/physics, in display order.
 * To add a topic, add one entry here. Notes open in the Reader screen (/reader/<id>).
 */
import type { Topic } from "./topic-types";

export type { NotesSection, Topic, TopicNotes } from "./topic-types";

export const PHYSICS_TOPICS: readonly Topic[] = [
  {
    id: "electrostatics",
    title: "Electrostatics",
    source: "NCERT Class 12",
    notes: {
      status: "reader",
      buttonLabel: "Open notes",
      // Book built from notes-src/electrostatics (see notes-src/build.mjs).
      src: "/notes/electrostatics.html",
    },
  },
  {
    id: "magnetism",
    title: "Magnetism",
    source: "NCERT Class 12",
    chapter: "Magnetism and Matter",
    notes: {
      status: "reader",
      buttonLabel: "Open notes",
      // Book built from notes-src/magnetism (original: claude.ai artifact XjbJqpKKGgSUZyvQiFk75W).
      src: "/notes/magnetism.html",
    },
  },
  {
    id: "newtons-laws-of-motion",
    title: "Newton's Laws of Motion",
    source: "NCERT Class 11",
    notes: {
      status: "reader",
      buttonLabel: "Open notes: Resultant of Two Forces",
      // Book built from notes-src/newton (original: claude.ai artifact XwQmJNvR9zd3zc79toqaAg).
      src: "/notes/newton-laws.html",
    },
  },
];
