"use client";

import { api, type S } from "@/src/lib/api";
import { RUN_TITLE, runHref } from "@/src/lib/assess";
import { useLoad } from "@/src/lib/useLoad";
import { CardLink, Section } from "./ui";

/**
 * Home: the API's lesson chapters for the open subject (lessons, quick check, topic tests) and any quiz
 * left unfinished. Shows nothing while loading, when there are none, or when the API cannot be reached,
 * so the notes chapters above always stay the same.
 */
export function HomeLearn({ subjectSlug }: { subjectSlug: string }) {
  const list = useLoad(() => api.chapters(subjectSlug), [subjectSlug]);
  const chapters = list.data?.chapters ?? [];
  const has = chapters.length > 0;
  const open = useLoad<S["OpenRuns"] | null>(() => (has ? api.openRuns() : Promise.resolve(null)), [has]);
  if (!has) return null;
  const runs = open.data?.runs ?? [];
  return (
    <div className="mt-6">
      {runs.length > 0 && (
        <Section title="Carry on">
          {runs.map((r) => (
            <CardLink key={r.id} href={runHref(r.kind, r.id)} title={RUN_TITLE[r.kind]} sub={`${r.progress.done} of ${r.progress.total} answered`} />
          ))}
        </Section>
      )}
      <Section title="Lessons and tests">
        {chapters.map((c) => (
          <CardLink key={c.id} href={`/learn/chapter/${c.id}`} title={c.title} sub={`${c.concept_count} topic${c.concept_count === 1 ? "" : "s"} · lessons, a quick check, topic tests`} />
        ))}
      </Section>
    </div>
  );
}
