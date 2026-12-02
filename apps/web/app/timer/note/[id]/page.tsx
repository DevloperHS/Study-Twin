import { Suspense } from "react";
import { ShortNoteScreen } from "@/components/app/ShortNoteScreen";

export default function Page({ params }: PageProps<"/timer/note/[id]">) {
  return <Suspense fallback={null}>{params.then((p) => <ShortNoteScreen sessionId={p.id} />)}</Suspense>;
}
