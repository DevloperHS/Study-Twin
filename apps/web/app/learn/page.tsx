"use client";

import { CardLink, Empty, ErrorBox, Loading, OfflineNote, Screen, SourceLabel } from "@/components/app/ui";
import { api } from "@/src/lib/api";
import { useCurrentSubject } from "@/src/lib/current";
import { useLoad } from "@/src/lib/useLoad";

/** GET /subjects/{subject}/chapters for the open subject. Only approved chapters come back. */
export default function LearnPage() {
  const s = useCurrentSubject();
  const list = useLoad(() => (s ? api.chapters(s.slug) : new Promise<never>(() => {})), [s?.slug]);
  return (
    <Screen title={s ? `${s.label} chapters` : "Chapters"} back="/home">
      <OfflineNote what="Loading chapters" />
      {list.loading && <Loading />}
      {list.error && <ErrorBox error={list.error} retry={list.reload} />}
      {list.data && (
        <div className="flex flex-col gap-3">
          {list.data.reviewed_by_person && list.data.chapters.length > 0 && (
            <div><SourceLabel label="Reviewed by a person" /></div>
          )}
          {list.data.chapters.length === 0 ? (
            <Empty title="No chapters yet">Chapters appear here once a person has reviewed and approved them.</Empty>
          ) : (
            list.data.chapters.map((c) => (
              <CardLink key={c.id} href={`/learn/chapter/${c.id}`} title={c.title} sub={`${c.concept_count} concept${c.concept_count === 1 ? "" : "s"}`} />
            ))
          )}
        </div>
      )}
    </Screen>
  );
}
