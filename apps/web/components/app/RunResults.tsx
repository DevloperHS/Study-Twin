"use client";

import Link from "next/link";
import { diagnosticSummary, lessonHref, nextTopicLink, testSummary, type Run } from "@/src/lib/assess";
import { stateInfo } from "./ProgressScreen";
import type { Finished } from "./RunPlayer";
import { Card, MainButton, Muted, Section } from "./ui";
import { WalkCard } from "./WalkCard";

function StateBadge({ state }: { state: string }) {
  const st = stateInfo(state);
  return <span className={`shrink-0 rounded-full px-3 py-1 font-display text-xs font-semibold ${st.cls}`}>{st.label}</span>;
}

/** End of a diagnostic: a first guess per topic (the API's words), and what it does not know yet. */
export function diagnosticResult(run: Run, chapterHref = "/learn"): Finished {
  const s = diagnosticSummary(run);
  return {
    footer: <MainButton href={chapterHref}>Go to the chapter</MainButton>,
    body: (
      <>
        <Card className="mb-6">
          <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">Your first guess</p>
          <p className="mt-1 font-body text-sm leading-5 text-title">{s.text || "This is a first guess, not a grade. It changes as you answer more."}</p>
        </Card>
        {s.concepts.length > 0 && (
          <Section title="Where you may be">
            <ul className="flex flex-col gap-2" data-testid="first-guess">
              {s.concepts.map((c) => (
                <li key={c.concept_id} className="rounded-2xl border-2 border-chip px-4 py-3">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-title">{c.name}</span>
                    <StateBadge state={c.state} />
                  </span>
                  {c.evidence_note && <span className="mt-1 block font-body text-xs text-muted">{c.evidence_note}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {s.not_known.length > 0 && (
          <Section title="Not known yet">
            {s.not_known.map((n) => (
              <Card key={n.concept_id}>
                <p className="font-display text-sm font-semibold text-title">{n.name}</p>
                <p className="mt-1 font-body text-xs text-muted">{n.text}</p>
              </Card>
            ))}
          </Section>
        )}
      </>
    ),
  };
}

/** End of a topic test: what passed, what is carried forward, and the next topic (open whatever the result). */
export function testResult(run: Run, fallbackHref = "/learn"): Finished {
  const s = testSummary(run);
  const next = nextTopicLink(s);
  return {
    footer: next ? <MainButton href={next.href}>Next topic: {next.name}</MainButton> : <MainButton href={fallbackHref}>Back to the chapter</MainButton>,
    body: (
      <>
        <Card className="mb-6">
          <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">Test finished</p>
          <p role="status" className="mt-1 font-body text-sm leading-5 text-title">{s.text}</p>
        </Card>
        {run.skipped_concepts.length > 0 && (
          <Section title="Not in this test">
            {run.skipped_concepts.map((c) => (
              <Muted key={c.id}>
                {c.name}: {c.reason}
              </Muted>
            ))}
          </Section>
        )}
        <Section title="Topics">
          <ul className="flex flex-col gap-2" data-testid="test-concepts">
            {s.concepts.map((c) => (
              <li key={c.concept_id} className="rounded-2xl border-2 border-chip px-4 py-3">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-title">{c.name}</span>
                  <span className={`shrink-0 rounded-full px-3 py-1 font-display text-xs font-semibold ${c.passed ? "bg-brand text-white" : "bg-chip text-chip-label"}`}>{c.passed ? "Passed" : "Not yet"}</span>
                </span>
                <span className="mt-1 block font-body text-xs leading-4 text-muted">{c.text}</span>
                {!c.passed && (
                  <span className="mt-1 flex flex-wrap gap-x-4">
                    <Link href={lessonHref(c.concept_id)} className="inline-flex min-h-11 items-center font-display text-sm font-medium text-brand underline">Read it again</Link>
                    <Link href={`/progress/concept/${c.concept_id}`} className="inline-flex min-h-11 items-center font-display text-sm font-medium text-brand underline">See what to work on</Link>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
        {s.carried_forward.length > 0 && (
          <Section title="Carried forward">
            <Muted>These come back as short refreshers when a later topic needs them.</Muted>
            {s.carried_forward.map((c) => (
              <Card key={c.concept_id}>
                <p className="font-display text-sm font-semibold text-title">{c.name}</p>
              </Card>
            ))}
          </Section>
        )}
      </>
    ),
  };
}

/** End of a root check: the API's walk (which earlier topic the gap may start in) and the student's choice. */
export function rootCheckResult(run: Run): Finished {
  const conceptId = run.concepts[0]?.id;
  return {
    footer: conceptId ? <MainButton href={`/progress/concept/${conceptId}`}>Back to the topic</MainButton> : <MainButton href="/progress">Back to progress</MainButton>,
    body: run.walk ? <WalkCard conceptId={run.walk.concept_id} walk={run.walk} /> : <Muted>{run.summary?.text || "The check is finished."}</Muted>,
  };
}
