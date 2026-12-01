import { Suspense } from "react";
import { RootCheckScreen } from "@/components/app/AssessmentScreens";

export default function Page({ params }: PageProps<"/progress/concept/[id]/root-check">) {
  return <Suspense fallback={null}>{params.then((p) => <RootCheckScreen conceptId={p.id} />)}</Suspense>;
}
