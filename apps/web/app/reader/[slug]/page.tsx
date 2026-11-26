import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotesReader } from "@/components/NotesReader";
import { isExternal, notesUrl, readerEntries, readerEntry } from "@/lib/topics";

/** Reader screen: /reader/<topic id>[?page=N]. Topics come from src/data/*-topics.ts. */
export function generateStaticParams() {
  return readerEntries().map((e) => ({ slug: e.topic.id }));
}

export async function generateMetadata({ params }: PageProps<"/reader/[slug]">): Promise<Metadata> {
  const entry = readerEntry((await params).slug);
  return { title: entry ? `${entry.topic.title} · Study Twin` : "Study Twin" };
}

/** `?page` is only known at request time, so reading it sits under Suspense. */
export default function ReaderPage({ params, searchParams }: PageProps<"/reader/[slug]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-dvh w-full max-w-[390px] bg-white" />}>
      <Reader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Reader({ params, searchParams }: Pick<PageProps<"/reader/[slug]">, "params" | "searchParams">) {
  const entry = readerEntry((await params).slug);
  if (!entry) notFound();
  const page = (await searchParams).page;
  const { subject, topic, src } = entry;
  return (
    <NotesReader
      title={topic.title}
      meta={topic.chapter ? `${topic.source} · ${topic.chapter}` : topic.source}
      src={notesUrl(src, typeof page === "string" ? page : null)}
      external={isExternal(src)}
      backHref={`/subjects/${subject.slug}`}
    />
  );
}
