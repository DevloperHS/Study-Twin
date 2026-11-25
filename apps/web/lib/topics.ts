import { PHYSICS_TOPICS, type Topic } from "@/src/data/physics-topics";
import type { SubjectId } from "./subjects";

/** Topics per subject. A subject with no entry shows "Topics coming soon". */
const TOPICS_BY_SUBJECT: Partial<Record<SubjectId, readonly Topic[]>> = {
  Physics: PHYSICS_TOPICS,
};

export function topicsFor(id: SubjectId): readonly Topic[] {
  return TOPICS_BY_SUBJECT[id] ?? [];
}

export function topicById(id: SubjectId, topicId: string): Topic | undefined {
  return topicsFor(id).find((t) => t.id === topicId);
}

/** Every (subject, topic) whose notes open inside the app. Used to prerender the reader pages. */
export function inAppTopics(): { subject: SubjectId; topic: Topic }[] {
  return Object.entries(TOPICS_BY_SUBJECT).flatMap(([subject, topics]) =>
    (topics ?? []).filter((t) => t.notes.status === "in-app").map((topic) => ({ subject: subject as SubjectId, topic })),
  );
}
