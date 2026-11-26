import { Suspense } from "react";
import { RevisionScreen } from "@/components/app/RevisionScreen";

export default function Page({ searchParams }: PageProps<"/revision">) {
  return (
    <Suspense fallback={null}>
      {searchParams.then((sp) => <RevisionScreen chapterId={typeof sp.chapter === "string" ? sp.chapter : undefined} />)}
    </Suspense>
  );
}
