import { Suspense } from "react";
import { ChapterScreen } from "@/components/app/ChapterScreen";

export default function Page({ params }: PageProps<"/learn/chapter/[id]">) {
  return <Suspense fallback={null}>{params.then((p) => <ChapterScreen id={p.id} />)}</Suspense>;
}
