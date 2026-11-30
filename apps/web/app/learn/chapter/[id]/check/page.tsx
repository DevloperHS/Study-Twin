import { Suspense } from "react";
import { DiagnosticScreen } from "@/components/app/AssessmentScreens";

export default function Page({ params }: PageProps<"/learn/chapter/[id]/check">) {
  return <Suspense fallback={null}>{params.then((p) => <DiagnosticScreen chapterId={p.id} />)}</Suspense>;
}
