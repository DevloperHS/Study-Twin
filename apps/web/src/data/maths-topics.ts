/**
 * Maths topics shown on /subjects/maths, in display order.
 * To add a topic, add one entry here. Notes open in the Reader screen (/reader/<id>).
 */
import type { Topic } from "./topic-types";

export const MATHS_TOPICS: readonly Topic[] = [
  {
    id: "three-dimensional-geometry",
    title: "Three Dimensional Geometry",
    source: "NCERT Class 12, Chapter 11",
    notes: {
      status: "reader",
      buttonLabel: "Open notes",
      // Book built from notes-src/three-d (see notes-src/build.mjs); 22 pages, #pageN opens page N.
      src: "/notes/three-d-geometry.html",
      sections: [
        { label: "Shortest distance", page: 13 },
        { label: "Exercises", page: 16 },
        { label: "Practice", page: 21 },
      ],
    },
  },
];
