import { electrostatics } from "./electrostatics";
import { magnetism } from "./magnetism";
import { newtonsLawsOfMotion } from "./newtons-laws-of-motion";
import { solidState } from "./solid-state";
import { threeDimensionalGeometry } from "./three-dimensional-geometry";
import type { Question } from "./types";

/** Quiz bank for each chapter slug. A missing or empty bank means the quiz is not ready. */
export const QUIZ_BANKS: Record<string, Question[]> = {
  electrostatics,
  magnetism,
  "newtons-laws-of-motion": newtonsLawsOfMotion,
  "solid-state": solidState,
  "three-dimensional-geometry": threeDimensionalGeometry,
};

export function quizBank(slug: string): Question[] {
  return QUIZ_BANKS[slug] ?? [];
}
