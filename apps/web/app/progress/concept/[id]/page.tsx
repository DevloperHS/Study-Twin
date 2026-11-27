import { Suspense } from "react";
import { LearnerConceptScreen } from "@/components/app/LearnerConceptScreen";

export default function Page({ params }: PageProps<"/progress/concept/[id]">) {
  return <Suspense fallback={null}>{params.then((p) => <LearnerConceptScreen conceptId={p.id} />)}</Suspense>;
}
