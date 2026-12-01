import { Suspense } from "react";
import { RunScreen } from "@/components/app/AssessmentScreens";

export default function Page({ params }: PageProps<"/learn/run/[kind]/[id]">) {
  return <Suspense fallback={null}>{params.then((p) => <RunScreen kind={p.kind} runId={p.id} />)}</Suspense>;
}
