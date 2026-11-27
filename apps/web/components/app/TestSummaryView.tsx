"use client";
import type { Run } from "@/src/lib/assess";
import { nextTopicLink, testSummary } from "@/src/lib/summaries";
import { Card, MainButton, Section } from "./ui";

/** The end of a topic test: what passed, what is carried forward (the API's evidence-based words), and the next topic, open even if failed. */
export function TestSummaryView({ run }: { run: Run }) {
  const s = testSummary(run);
  const next = nextTopicLink(s);
  return (
    <>
      <h2 className="m-0 mb-2 font-display text-xl font-bold text-title">Topic test finished</h2>
      {s.text ? <p className="mt-0 font-body text-sm leading-5 text-title">{s.text}</p> : null}
      <ul className="m-0 mb-5 list-none p-0" data-testid="test-concepts">
        {s.concepts.map((c) => (
          <li key={c.concept_id} className="border-t border-chip py-3">
            <p className="m-0 flex justify-between gap-3 font-display text-[15px] font-semibold text-title">
              <span>{c.name}</span>
              <span>{c.passed ? "Passed" : "Not yet"}</span>
            </p>
            {c.text ? <p className="m-0 font-body text-xs text-muted">{c.text}</p> : null}
          </li>
        ))}
      </ul>
      <div data-testid="carried-forward">
        <Section title="Carried forward">
          {s.carried_forward.length === 0 ? (
            <p className="m-0 font-body text-sm text-muted">Nothing is carried forward from this test.</p>
          ) : (
            <>
              <p className="mt-0 mb-2 font-body text-xs text-muted">These may need another look. They come back as short refreshers when they matter.</p>
              <div className="flex flex-col gap-2">
                {s.carried_forward.map((c) => (
                  <Card key={c.concept_id}>
                    <p className="m-0 font-display text-[15px] font-semibold text-title">{c.name}</p>
                    <p className="m-0 font-body text-xs text-muted">{c.text}</p>
                  </Card>
                ))}
              </div>
            </>
          )}
        </Section>
      </div>
      {next ? (
        <>
          <p className="mt-0 mb-2 text-center font-body text-xs text-muted">The next topic is open, whatever the result.</p>
          <MainButton href={next.href}>Open the next topic: {next.name}</MainButton>
        </>
      ) : (
        <MainButton href={run.chapter_id ? `/learn/chapter/${run.chapter_id}` : "/learn"}>Back to the chapter</MainButton>
      )}
    </>
  );
}
