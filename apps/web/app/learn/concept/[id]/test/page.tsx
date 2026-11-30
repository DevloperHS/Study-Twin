import { Suspense } from "react";
import { TopicTestScreen } from "@/components/app/AssessmentScreens";

export default function Page({ params }: PageProps<"/learn/concept/[id]/test">) {
  return <Suspense fallback={null}>{params.then((p) => <TopicTestScreen conceptId={p.id} />)}</Suspense>;
}
