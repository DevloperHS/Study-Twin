"use client";
import Link from "next/link";
import { useState } from "react";
import { MathText } from "@/components/MathText";
import { useRefreshers, useSessionId, type RefresherList } from "@/lib/queries-assess";

const KIND: Record<string, string> = {
  short_explanation: "Short explanation",
  diagram: "Diagram",
  worked_example: "Worked example",
  numerical_problem: "One problem to try",
  lesson_reference: "Back to the lesson",
};

function Card({ r }: { r: RefresherList["refreshers"][number] }) {
  const [why, setWhy] = useState(false);
  const id = `why-${r.concept_id}`;
  return (
    <section data-testid="refresher" aria-label={`Refresher: ${r.name}`} className="mb-4 rounded-xl border border-line p-4">
      <p className="m-0 text-sm text-muted">A quick refresher · {KIND[r.kind] ?? "Refresher"}</p>
      <h3 className="m-0 mb-2 text-lg font-semibold">{r.name}</h3>
      {r.body ? (
        <p className="m-0 whitespace-pre-line leading-relaxed" data-testid="refresher-body">
          <MathText text={r.body} />
        </p>
      ) : (
        <Link href={`/lesson?c=${r.concept_id}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
          Open the {r.name} lesson
        </Link>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={why}
          aria-controls={id}
          onClick={() => setWhy((w) => !w)}
          className="min-h-11 rounded-lg border border-black bg-white px-4 font-semibold"
        >
          Why this?
        </button>
        <Link href={`/practice?c=${r.concept_id}`} className="inline-flex min-h-11 items-center px-2 font-semibold underline underline-offset-4">
          Practise this
        </Link>
      </div>
      {why ? (
        <p id={id} data-testid="why-text" className="mb-0 mt-2 text-muted">
          {r.reason}
        </p>
      ) : null}
    </section>
  );
}

/** Short refreshers for weak prerequisites when a topic opens (at most 2 per study session, decided by the API). */
export function Refreshers({ conceptId }: { conceptId: string }) {
  const session = useSessionId();
  const q = useRefreshers(conceptId, session.id);
  const list = q.data?.refreshers ?? [];
  // No running session, a stale session id or an error: no refresher, and the lesson itself is unaffected.
  if (list.length === 0) return null;
  return (
    <div aria-label="Refreshers" role="region" className="mb-4">
      {list.map((r) => (
        <Card key={r.concept_id} r={r} />
      ))}
    </div>
  );
}
