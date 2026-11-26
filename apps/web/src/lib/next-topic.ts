"use client";
import { useConcept } from "@/lib/queries";

/** The chapter a concept belongs to, for the "Back to the chapter" link when no next topic is named. */
export function useChapterHref(conceptId: string | null): string | null {
  const chapterId = useConcept(conceptId).data?.chapter_id ?? null;
  return chapterId ? `/chapter?id=${chapterId}` : null;
}
