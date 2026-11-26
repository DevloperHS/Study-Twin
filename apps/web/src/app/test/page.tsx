"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { RunPlayer } from "@/components/RunPlayer";
import { Screen } from "@/components/Screen";
import { StartNotice } from "@/components/StartNotice";
import { TestSummaryView } from "@/components/TestSummaryView";
import { useOnline } from "@/lib/online";
import { useStartRun } from "@/lib/start-run";

function TestBody() {
  const params = useSearchParams();
  const router = useRouter();
  const online = useOnline();
  const runId = params.get("run");
  const concept = params.get("concept");
  const chapter = params.get("chapter");
  const body = runId ? null : concept ? { concept_ids: [concept] } : chapter ? { chapter_id: chapter } : null;
  const start = useStartRun("topic_test", body, online);

  // The address carries the run, so a reload or a closed app resumes the same test.
  useEffect(() => {
    if (start.run) router.replace(`/test?run=${start.run.id}`);
  }, [start.run, router]);

  if (runId) return <RunPlayer kind="topic_test" runId={runId} summary={(run) => <TestSummaryView run={run} />} />;
  if (!body) return <p className="my-8">Pick a topic first, then take its test.</p>;
  return <StartNotice what="Tests" online={online} error={start.error} starting={start.starting} />;
}

export default function TestPage() {
  return (
    <Screen title="Topic test" back={{ href: "/", label: "Home" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <TestBody />
      </Suspense>
    </Screen>
  );
}
