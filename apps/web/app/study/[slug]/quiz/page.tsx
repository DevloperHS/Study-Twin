import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuizScreen } from "@/components/app/QuizScreen";
import { readerEntries, readerEntry } from "@/lib/topics";

export function generateStaticParams() {
  return readerEntries().map((e) => ({ slug: e.topic.id }));
}

export default function Page({ params }: PageProps<"/study/[slug]/quiz">) {
  return (
    <Suspense fallback={null}>
      {params.then((p) => {
        const e = readerEntry(p.slug);
        if (!e) notFound();
        return <QuizScreen slug={p.slug} title={e.topic.title} />;
      })}
    </Suspense>
  );
}
