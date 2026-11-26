"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { RunPlayer } from "@/components/RunPlayer";
import { Screen } from "@/components/Screen";
import { StartNotice } from "@/components/StartNotice";
import type { Run } from "@/lib/assess";
import { useOnline } from "@/lib/online";
import { STATE_LABEL, type ConceptState } from "@/lib/queries";
import { useStartRun } from "@/lib/start-run";
import { diagnosticSummary } from "@/lib/summaries";

function Result({ run, chapter }: { run: Run; chapter: string | null }) {
  const s = diagnosticSummary(run);
  return (
    <>
      <h2 className="m-0 mb-2 text-xl font-semibold">Your first guess</h2>
      <div data-testid="first-guess">
        <p className="mt-0">
          This is a first guess from a few quick questions. It is not a grade, and it changes as you answer more.
        </p>
        {s.concepts.length > 0 ? (
          <ul className="m-0 mb-4 list-none p-0">
            {s.concepts.map((c) => (
              <li key={c.concept_id} className="border-t border-line py-3">
                <p className="m-0 flex justify-between gap-3 font-semibold">
                  <span>{c.name}</span>
                  <span>{STATE_LABEL[c.state as ConceptState] ?? c.state}</span>
                </p>
                {c.evidence_note ? <p className="m-0 text-sm text-muted">{c.evidence_note}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {s.not_known.length > 0 ? (
        <section data-testid="not-known" aria-labelledby="nk" className="mb-6">
          <h3 id="nk" className="m-0 mb-1 text-lg font-semibold">
            What this first guess does not know
          </h3>
          <ul className="m-0 list-none p-0">
            {s.not_known.map((n) => (
              <li key={n.concept_id} className="border-t border-line py-3">
                <p className="m-0 font-semibold">{n.name}</p>
                <p className="m-0 text-sm text-muted">{n.text}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <MainButton href={chapter ? `/chapter?id=${chapter}` : "/"}>{chapter ? "Go to the chapter" : "Back to Today"}</MainButton>
    </>
  );
}

function DiagnosticBody() {
  const params = useSearchParams();
  const router = useRouter();
  const online = useOnline();
  const runId = params.get("run");
  // `chapter` is the chapter name the API uses; `cid` is the chapter page to go back to.
  const chapter = params.get("chapter");
  const subject = params.get("subject");
  const cid = params.get("cid");
  const [go, setGo] = useState(false);
  const start = useStartRun("diagnostic", go && chapter ? { chapter_id: chapter, subject } : null, online);

  useEffect(() => {
    if (start.run) router.replace(`/diagnostic?run=${start.run.id}${cid ? `&cid=${cid}` : ""}`);
  }, [start.run, router, cid]);

  if (runId) return <RunPlayer kind="diagnostic" runId={runId} skippable summary={(run) => <Result run={run} chapter={cid} />} />;
  if (!chapter) return <p className="my-8">Open a chapter first, then start its quick questions.</p>;
  if (go) return <StartNotice what="Questions" online={online} error={start.error} starting={start.starting} />;

  return (
    <>
      <p className="mt-0">Three quick questions on what this chapter builds on. They give a first guess of where you are, not a grade.</p>
      <p className="rounded-lg border border-line p-4" data-testid="diagnostic-skip-note">
        You can skip them. If you do, we will not know what you already know about what this chapter builds on, so you start at the beginning and the app learns from your answers as you go.
      </p>
      <Link href={cid ? `/chapter?id=${cid}` : "/"} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Skip the questions for now
      </Link>
      <MainButton onClick={() => setGo(true)} note={online ? undefined : "Questions need internet."}>
        Start the 3 questions
      </MainButton>
    </>
  );
}

export default function DiagnosticPage() {
  return (
    <Screen title="Quick questions" back={{ href: "/", label: "Home" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <DiagnosticBody />
      </Suspense>
    </Screen>
  );
}
