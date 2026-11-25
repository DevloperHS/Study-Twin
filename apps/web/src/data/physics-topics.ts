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
    notes: { status: "coming-soon", what: "Electric field notes" },
  },
  {
    id: "magnetism",
    title: "Magnetism",
    source: "NCERT Class 12",
    chapter: "Magnetism and Matter",
    notes: {
      status: "reader",
      buttonLabel: "Open notes",
      // Local copy of https://claude.ai/artifact/XjbJqpKKGgSUZyvQiFk75W (claude.ai cannot be framed).
      src: "/notes/magnetism/index.html",
    },
  },
  {
    id: "newtons-laws-of-motion",
    title: "Newton's Laws of Motion",
    source: "NCERT Class 11",
    notes: {
      status: "reader",
      buttonLabel: "Open notes: Resultant of Two Forces",
      // Local copy of https://claude.ai/artifact/XwQmJNvR9zd3zc79toqaAg (claude.ai cannot be framed).
      src: "/notes/newtons-laws/index.html",
    },
  },
];
