import { Suspense } from "react";
import { LessonReader } from "@/components/app/LessonReader";

export default function Page({ params }: PageProps<"/learn/concept/[id]">) {
  return <Suspense fallback={null}>{params.then((p) => <LessonReader conceptId={p.id} />)}</Suspense>;
}
