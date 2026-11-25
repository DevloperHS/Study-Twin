import { PHYSICS_TOPICS, type Topic } from "@/src/data/physics-topics";
import type { SubjectId } from "./subjects";

/** Topics per subject. A subject with no entry shows "Topics coming soon". */
const TOPICS_BY_SUBJECT: Partial<Record<SubjectId, readonly Topic[]>> = {
  Physics: PHYSICS_TOPICS,
};

export function topicsFor(id: SubjectId): readonly Topic[] {
  return TOPICS_BY_SUBJECT[id] ?? [];
}
