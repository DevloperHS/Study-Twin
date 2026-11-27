"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { Run } from "@/src/lib/assess";
import { useStartRun } from "@/src/lib/start-run";
import { diagnosticSummary } from "@/src/lib/summaries";
import { RunPlayer } from "./RunPlayer";
import { STATE } from "./RevisionScreen";
import { StartNotice } from "./StartNotice";
import { TestSummaryView } from "./TestSummaryView";
import { Card, MainButton, Screen, SecondaryButton, Section, useOnline } from "./ui";

const Note = ({ children }: { children: ReactNode }) => <p className="my-6 font-body text-sm text-muted">{children}</p>;

/* ---------------- topic test: /test?concept=<id> | /test?chapter=<id> | /test?run=<id> ---------------- */
export function TestScreen() {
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

  return (
    <Screen title="Topic test" back="/home">
      {runId ? (
        <RunPlayer kind="topic_test" runId={runId} summary={(run) => <TestSummaryView run={run} />} />
      ) : !body ? (
        <Note>Pick a topic first, then take its test.</Note>
      ) : (
        <StartNotice what="Tests" online={online} error={start.error} starting={start.starting} />
      )}
    </Screen>
  );
}

/* ---------------- diagnostic: /diagnostic?chapter=<name>&subject=<s>&cid=<chapter page id> | ?run=<id> ---------------- */
function DiagnosticResult({ run, cid }: { run: Run; cid: string | null }) {
  const s = diagnosticSummary(run);
  return (
    <>
      <h2 className="m-0 mb-2 font-display text-xl font-bold text-title">Your first guess</h2>
      <div data-testid="first-guess">
        <p className="mt-0 font-body text-sm leading-5 text-title">This is a first guess from a few quick questions. It is not a grade, and it changes as you answer more.</p>
        {s.concepts.length > 0 ? (
          <ul className="m-0 mb-5 list-none p-0">
            {s.concepts.map((c) => (
              <li key={c.concept_id} className="border-t border-chip py-3">
                <p className="m-0 flex justify-between gap-3 font-display text-[15px] font-semibold text-title">
                  <span>{c.name}</span>
                  <span>{STATE[c.state] ?? c.state}</span>
                </p>
                {c.evidence_note ? <p className="m-0 font-body text-xs text-muted">{c.evidence_note}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {s.not_known.length > 0 ? (
        <div data-testid="not-known">
          <Section title="What this first guess does not know">
            <ul className="m-0 list-none p-0">
              {s.not_known.map((n) => (
                <li key={n.concept_id} className="border-t border-chip py-3">
                  <p className="m-0 font-display text-[15px] font-semibold text-title">{n.name}</p>
                  <p className="m-0 font-body text-xs text-muted">{n.text}</p>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      ) : null}
      <MainButton href={cid ? `/learn/chapter/${cid}` : "/home"}>{cid ? "Go to the chapter" : "Back to home"}</MainButton>
    </>
  );
}

export function DiagnosticScreen() {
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

  const back = cid ? `/learn/chapter/${cid}` : "/home";
  return (
    <Screen title="Quick questions" back={back}>
      {runId ? (
        <RunPlayer kind="diagnostic" runId={runId} skippable summary={(run) => <DiagnosticResult run={run} cid={cid} />} />
      ) : !chapter ? (
        <Note>Open a chapter first, then start its quick questions.</Note>
      ) : go ? (
        <StartNotice what="Questions" online={online} error={start.error} starting={start.starting} />
      ) : (
        <>
          <p className="mt-0 font-body text-[15px] leading-6 text-title">Three quick questions on what this chapter builds on. They give a first guess of where you are, not a grade.</p>
          <div data-testid="diagnostic-skip-note" className="mb-4">
            <Card>
              <p className="m-0 font-body text-sm leading-5 text-title">
                You can skip them. If you do, we will not know what you already know about what this chapter builds on, so you start at the beginning and the app learns from your answers as you go.
              </p>
            </Card>
          </div>
          <div className="mb-3">
            <MainButton onClick={() => setGo(true)} disabled={!online}>
              Start the 3 questions
            </MainButton>
            {!online && <p className="mt-2 mb-0 text-center font-body text-xs text-muted">Questions need internet.</p>}
          </div>
          <Link href={back} className="flex min-h-11 items-center justify-center font-display text-sm font-medium text-brand underline">
            Skip the questions for now
          </Link>
        </>
      )}
    </Screen>
  );
}

/* ---------------- root check: /root-check?concept=<id> | ?run=<id>&concept=<id> ---------------- */
export function RootCheckScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const online = useOnline();
  const runId = params.get("run");
  const concept = params.get("concept");
  const [go, setGo] = useState(false);
  const start = useStartRun("root_check", go && concept ? { concept_id: concept } : null, online);

  useEffect(() => {
    if (start.run) router.replace(`/root-check?run=${start.run.id}&concept=${concept ?? ""}`);
  }, [start.run, router, concept]);

  // The walk's result (the likely root and the choice) is shown by the topic's progress screen, where it already lives.
  const resultHref = (run: Run) => `/progress/concept/${run.concepts[0]?.id ?? concept ?? ""}`;
  return (
    <Screen title="Find the root" back={concept ? `/progress/concept/${concept}` : "/progress"}>
      {runId ? (
        <RunPlayer
          kind="root_check"
          runId={runId}
          summary={(run) => (
            <>
              <h2 className="m-0 mb-2 font-display text-xl font-bold text-title">Checks finished</h2>
              <p className="mt-0 font-body text-sm leading-5 text-title">The result, and where the trouble may start, is on this topic&apos;s progress page.</p>
              <MainButton href={resultHref(run)}>See what the checks show</MainButton>
            </>
          )}
        />
      ) : !concept ? (
        <Note>Open a topic in your progress and start the checks from there.</Note>
      ) : go ? (
        <StartNotice what="Checks" online={online} error={start.error} starting={start.starting} />
      ) : (
        <>
          <p data-testid="root-intro" className="mt-0 font-body text-[15px] leading-6 text-title">
            You may keep missing this topic because of something it builds on. A few short checks look at those earlier ideas, one at a time, and show where the trouble may start.
          </p>
          <MainButton onClick={() => setGo(true)} disabled={!online}>
            Start the short checks
          </MainButton>
          {!online && <p className="mt-2 mb-0 text-center font-body text-xs text-muted">The checks need internet.</p>}
          <div className="mt-3">
            <SecondaryButton onClick={() => router.back()}>Not now</SecondaryButton>
          </div>
        </>
      )}
    </Screen>
  );
}
