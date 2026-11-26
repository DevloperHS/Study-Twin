"use client";
import { useEffect } from "react";
import { MainButton } from "@/components/MainButton";
import type { Run } from "@/lib/assess";
import { markTopicCompleted } from "@/lib/milestone";
import { useNextTopic } from "@/lib/next-topic";
import { testSummary } from "@/lib/summaries";

/** The end of a topic test: what passed, what is carried forward (the API's evidence-based words), and the next topic, open even if failed. */
export function TestSummaryView({ run }: { run: Run }) {
  const s = testSummary(run);
  const last = run.concepts[run.concepts.length - 1]?.id ?? null;
  const { next, chapterHref, ready } = useNextTopic(last);
  useEffect(() => markTopicCompleted(), []);
  return (
    <>
      <h2 className="m-0 mb-2 text-xl font-semibold">Topic test finished</h2>
      {s.text ? <p className="mt-0">{s.text}</p> : null}
      <ul className="m-0 mb-6 list-none p-0" data-testid="test-concepts">
        {s.concepts.map((c) => (
          <li key={c.concept_id} className="border-t border-line py-3">
            <p className="m-0 flex justify-between gap-3 font-semibold">
              <span>{c.name}</span>
              <span>{c.passed ? "Passed" : "Not yet"}</span>
            </p>
            {c.text ? <p className="m-0 text-sm text-muted">{c.text}</p> : null}
          </li>
        ))}
      </ul>
      <section aria-labelledby="carried" data-testid="carried-forward" className="mb-6">
        <h3 id="carried" className="m-0 mb-1 text-lg font-semibold">
          Carried forward
        </h3>
        {s.carried_forward.length === 0 ? (
          <p className="m-0 border-t border-line pt-3 text-muted">Nothing is carried forward from this test.</p>
        ) : (
          <>
            <p className="mb-2 mt-0 text-sm text-muted">These may need another look. They come back as short refreshers when they matter.</p>
            <ul className="m-0 list-none p-0">
              {s.carried_forward.map((c) => (
                <li key={c.concept_id} className="border-t border-line py-3">
                  <p className="m-0 font-semibold">{c.name}</p>
                  <p className="m-0 text-sm text-muted">{c.text}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {next ? (
        <MainButton href={next.href} note="The next topic is open, whatever the result.">
          Open the next topic: {next.name}
        </MainButton>
      ) : chapterHref ? (
        <MainButton href={chapterHref}>{ready ? "Back to the chapter" : "Back to the chapter"}</MainButton>
      ) : (
        <MainButton href="/">Back to Today</MainButton>
      )}
    </>
  );
}
