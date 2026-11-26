"use client";
import { useChapter, useConcept } from "@/lib/queries";

export type NextTopic = { href: string; name: string } | null;

/** The topic after this one: the next in the chapter, else the first topic of the chapter it leads to. */
export function useNextTopic(conceptId: string | null): { next: NextTopic; chapterHref: string | null; ready: boolean } {
  const concept = useConcept(conceptId);
  const chapterId = concept.data?.chapter_id ?? null;
  const chapter = useChapter(chapterId);
  const concepts = chapter.data?.concepts ?? [];
  const at = concepts.findIndex((c) => c.id === conceptId);
  const inChapter = at >= 0 ? concepts[at + 1] : undefined;
  const leadsTo = !inChapter ? (chapter.data?.leads_to[0]?.chapter_id ?? null) : null;
  const leads = useChapter(leadsTo);
  const first = leads.data?.concepts[0];
  const next = inChapter ? { href: `/lesson?c=${inChapter.id}`, name: inChapter.name } : first ? { href: `/lesson?c=${first.id}`, name: first.name } : null;
  const ready = !concept.isPending && (!chapterId || !chapter.isPending) && (!leadsTo || !leads.isPending);
  return { next, chapterHref: chapterId ? `/chapter?id=${chapterId}` : null, ready };
}
