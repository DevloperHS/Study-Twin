/**
 * Chemistry topics shown on /subjects/chemistry, in display order.
 * To add a topic, add one entry here. Notes open in the Reader screen (/reader/<id>).
 */
import type { Topic } from "./topic-types";

export const CHEMISTRY_TOPICS: readonly Topic[] = [
  {
    id: "solid-state",
    title: "The Solid State",
    source: "NCERT Class 12, Unit 1",
    notes: {
      status: "reader",
      buttonLabel: "Open notes",
      // Book-style reader, 13 pages; #pageN opens page N.
      src: "/notes/solid-state.html",
      sections: [{ label: "Voids", page: 6 }],
    },
  },
];
