"use client";

import Link from "next/link";
import { Card, CardLink, ErrorBox, Loading, MainButton, Muted, OfflineNote, Screen, Section, SourceLabel } from "./ui";
import { PrerequisiteGraph } from "./PrerequisiteGraph";
import { api } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";

/** Chapter overview (GET /chapters/{id}) and its prerequisite graph (GET /graph/{chapter_id}). */
export function ChapterScreen({ id }: { id: string }) {
  const ch = useLoad(() => api.chapter(id), [id]);
  const graph = useLoad(() => api.graph(id), [id]);
  // The quick questions are keyed by the chapter name the learner model stores on its concepts, so it is read from the map.
  const map = useLoad(() => api.learnerMap(), []);
  const first = ch.data?.concepts[0];
  const ids = ch.data?.concepts.map((c) => c.id) ?? [];
  const chapterName = map.data?.concepts.find((k) => ids.includes(k.concept_id))?.chapter ?? ch.data?.title ?? "";
  return (
    <Screen
      title={ch.data?.title || "Chapter"}
      back="/learn"
      footer={first ? <MainButton href={`/learn/concept/${first.id}`}>Start: {first.name}</MainButton> : undefined}
    >
      <OfflineNote what="Loading this chapter" />
      {ch.loading && <Loading />}
      {ch.error && <ErrorBox error={ch.error} retry={ch.reload} />}
      {ch.data && (
        <>
          {ch.data.reviewed_by_person && <div className="mb-3"><SourceLabel label="Reviewed by a person" /></div>}
          <Section title="What it covers">
            <p className="font-body text-[15px] leading-6 text-title">{ch.data.covers}</p>
          </Section>
          <Section title="Why it matters">
            <p className="font-body text-[15px] leading-6 text-title">{ch.data.why_it_matters}</p>
          </Section>
          <Section title="Concepts">
            {ch.data.concepts.map((c) => (
              <CardLink key={c.id} href={`/learn/concept/${c.id}`} title={c.name} sub={`Difficulty ${c.difficulty} of 5`} />
            ))}
          </Section>
          {ch.data.prerequisites.length > 0 && (
            <Section title="You need first (other chapters)">
              {ch.data.prerequisites.map((p) => (
                <CardLink key={p.concept_id} href={`/learn/concept/${p.concept_id}`} title={p.name} />
              ))}
            </Section>
          )}
          <Section title="Prerequisite map">
            {graph.loading && <Loading />}
            {graph.error && <ErrorBox error={graph.error} retry={graph.reload} />}
            {graph.data && <PrerequisiteGraph graph={graph.data} chapterId={id} />}
          </Section>
          <Section title="Leads to">
            <Muted>{ch.data.leads_to_text}</Muted>
            {ch.data.leads_to.map((l) => (
              <CardLink key={l.chapter_id} href={`/learn/chapter/${l.chapter_id}`} title={l.title} />
            ))}
          </Section>
          {!map.loading && (
            <div className="mb-3">
              <Card>
                <Link
                  href={`/diagnostic?chapter=${encodeURIComponent(chapterName)}&subject=${encodeURIComponent(ch.data.subject)}&cid=${id}`}
                  className="flex min-h-11 items-center font-display text-sm font-medium text-brand underline"
                >
                  Start with 3 quick questions
                </Link>
              </Card>
            </div>
          )}
          <Card>
            <Link href={`/revision?chapter=${id}`} className="flex min-h-11 items-center font-display text-sm font-medium text-brand underline">
              Revise this chapter
            </Link>
          </Card>
        </>
      )}
    </Screen>
  );
}
