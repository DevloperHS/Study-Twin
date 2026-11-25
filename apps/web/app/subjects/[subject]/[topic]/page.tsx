import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotesReader } from "@/components/NotesReader";
import { PhoneCard } from "@/components/PhoneCard";
import { subjectBySlug } from "@/lib/subjects";
import { inAppTopics, topicById } from "@/lib/topics";

/** No topic has this id, so it renders "not found". */
const NO_NOTES_YET = "_none";

/**
 * Runs once per subject from the parent segment: prerender that subject's in-app notes.
 * Cache Components needs at least one entry per subject, so a subject with none gets a placeholder.
 */
export function generateStaticParams({ params }: { params: { subject: string } }) {
  const subject = subjectBySlug(params.subject);
  const topics = inAppTopics()
    .filter((t) => t.subject === subject?.id)
    .map((t) => ({ topic: t.topic.id }));
  return topics.length ? topics : [{ topic: NO_NOTES_YET }];
}

async function resolve(params: PageProps<"/subjects/[subject]/[topic]">["params"]) {
  const p = await params;
  const subject = subjectBySlug(p.subject);
  const topic = subject && topicById(subject.id, p.topic);
  if (!subject || !topic || topic.notes.status !== "in-app") return null;
  return { subject, topic, src: topic.notes.src };
}

export async function generateMetadata({ params }: PageProps<"/subjects/[subject]/[topic]">): Promise<Metadata> {
  const r = await resolve(params);
  return { title: r ? `${r.topic.title} notes · Study Twin` : "Study Twin" };
}

/** Topic ids not listed above are only known at request time, so the param read sits under Suspense. */
export default function TopicNotesPage({ params }: PageProps<"/subjects/[subject]/[topic]">) {
  return (
    <Suspense fallback={<PhoneCard>{null}</PhoneCard>}>
      <Reader params={params} />
    </Suspense>
  );
}

async function Reader({ params }: { params: PageProps<"/subjects/[subject]/[topic]">["params"] }) {
  const r = await resolve(params);
  if (!r) notFound();
  const { subject, topic, src } = r;
  return (
    <NotesReader
      title={topic.title}
      meta={topic.chapter ? `${topic.source} · ${topic.chapter}` : topic.source}
      src={src}
      backHref={`/subjects/${subject.slug}`}
      backLabel={subject.label}
    />
  );
}
