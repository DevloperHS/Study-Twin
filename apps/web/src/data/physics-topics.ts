/**
 * Physics topics shown on /subjects/physics, in display order.
 * To add a topic, add one entry here. Notes open in a new tab.
 */
export type TopicNotes =
  /** Notes are published: show a button that opens `href` in a new tab. */
  | { status: "ready"; buttonLabel: string; href: string }
  /** Notes are not written yet: show "Coming soon". `what` says which notes. */
  | { status: "coming-soon"; what: string };

export type Topic = {
  /** Stable, unique, kebab-case. */
  id: string;
  title: string;
  /** Where the topic is in the syllabus, e.g. "NCERT Class 12". */
  source: string;
  /** NCERT chapter name, when it differs from the title. */
  chapter?: string;
  notes: TopicNotes;
};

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
      status: "ready",
      buttonLabel: "Open notes",
      href: "https://claude.ai/artifact/XjbJqpKKGgSUZyvQiFk75W",
    },
  },
  {
    id: "newtons-laws-of-motion",
    title: "Newton's Laws of Motion",
    source: "NCERT Class 11",
    notes: {
      status: "ready",
      buttonLabel: "Open notes: Resultant of Two Forces",
      href: "https://claude.ai/artifact/XwQmJNvR9zd3zc79toqaAg",
    },
  },
];
