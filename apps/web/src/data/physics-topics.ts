/**
 * Physics topics shown on /subjects/physics, in display order.
 * To add a topic, add one entry here. Notes open in a new tab.
 */
export type TopicNotes =
  /**
   * Notes live in this app (`public/notes/...`): the button opens the in-app reader at
   * /subjects/<subject>/<topic id>, which shows `src` full screen with Focus mode.
   */
  | { status: "in-app"; buttonLabel: string; src: string }
  /** Notes are published elsewhere: show a button that opens `href` in a new tab. */
  | { status: "external"; buttonLabel: string; href: string }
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
      status: "in-app",
      buttonLabel: "Open notes",
      // Copy of https://claude.ai/artifact/XjbJqpKKGgSUZyvQiFk75W (see public/notes/README.md).
      src: "/notes/magnetism/index.html",
    },
  },
  {
    id: "newtons-laws-of-motion",
    title: "Newton's Laws of Motion",
    source: "NCERT Class 11",
    notes: {
      status: "external",
      buttonLabel: "Open notes: Resultant of Two Forces",
      href: "https://claude.ai/artifact/XwQmJNvR9zd3zc79toqaAg",
    },
  },
];
