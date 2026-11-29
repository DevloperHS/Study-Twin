import { notFound } from "next/navigation";
import { Suspense } from "react";
import { StudyScreen } from "@/components/app/StudyScreen";
import { notesUrl, readerEntries, readerEntry } from "@/lib/topics";

/** /study/<chapter id>: pick a study time, read the notes with a timer, then the quiz. */
export function generateStaticParams() {
  return readerEntries().map((e) => ({ slug: e.topic.id }));
}

export default function Page({ params }: PageProps<"/study/[slug]">) {
  return (
    <Suspense fallback={null}>
      {params.then((p) => {
        const e = readerEntry(p.slug);
        if (!e) notFound();
        return <StudyScreen slug={e.topic.id} title={e.topic.title} src={notesUrl(e.src, null)} />;
      })}
    </Suspense>
  );
}
