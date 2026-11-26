"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MainButton } from "@/components/MainButton";
import { MathText } from "@/components/MathText";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { STATE_LABEL, type ConceptState } from "@/lib/queries";
import { useChapterSet, type ChapterSet } from "@/lib/queries-assess";

function Section({ id, title, empty, children }: { id: string; title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="m-0 mb-1 text-xl font-semibold">
        {title}
      </h2>
      {children.length === 0 ? <p className="m-0 border-t border-line pt-3 text-muted">{empty}</p> : <ul className="m-0 list-none p-0">{children}</ul>}
    </section>
  );
}

const row = "border-t border-line py-3";

function Set({ s }: { s: ChapterSet }) {
  const first = s.low_mastery[0];
  return (
    <>
      <p className="mt-0 text-muted">Everything in {s.chapter} that your answers say may need another look.</p>
      <Section id="missed" title="Questions you missed" empty="No missed questions in this chapter.">
        {s.missed_questions.map((m) => (
          <li key={m.question_id} data-testid="missed-question" className={row}>
            <p className="m-0 text-sm text-muted">{m.concept}</p>
            <p className="m-0 whitespace-pre-line">
              <MathText text={m.stem} />
            </p>
          </li>
        ))}
      </Section>
      <Section id="low" title="Topics to revisit" empty="No topic needs a revisit right now.">
        {s.low_mastery.map((c) => (
          <li key={c.concept_id} data-testid="low-mastery" className={row}>
            <Link href={`/lesson?c=${c.concept_id}`} className="flex min-h-11 items-center justify-between gap-3">
              <span>{c.name}</span>
              <span className="text-sm font-semibold">{STATE_LABEL[c.state as ConceptState] ?? c.state}</span>
            </Link>
          </li>
        ))}
      </Section>
      <Section id="notes" title="Your saved notes" empty="You have no saved notes in this chapter.">
        {s.notes.map((n) => (
          <li key={n.note_id} className={row}>
            <p className="m-0 text-sm text-muted">{n.selected_text}</p>
            <p className="m-0">{n.note_text}</p>
          </li>
        ))}
      </Section>
      <Section id="beliefs" title="Ideas that keep coming back" empty="No idea keeps coming back.">
        {s.repeating_beliefs.map((b, i) => (
          <li key={`${b.concept_id}-${i}`} className={row}>
            <p className="m-0 font-semibold">{b.concept}</p>
            <p className="m-0 text-sm text-muted">
              {b.belief} (may be wrong; evidence from {b.evidence_count} questions)
            </p>
          </li>
        ))}
      </Section>
      {first ? <MainButton href={`/lesson?c=${first.concept_id}`}>Revise: {first.name}</MainButton> : <MainButton href="/">Back to Today</MainButton>}
    </>
  );
}

function RevisionBody() {
  const params = useSearchParams();
  const q = useChapterSet(params.get("chapter"), params.get("subject"));
  if (!params.get("chapter")) return <p className="my-8">Open a chapter and choose Revise this chapter.</p>;
  return (
    <QueryGate query={q} what="the revision set">
      {(s) => <Set s={s} />}
    </QueryGate>
  );
}

export default function RevisionPage() {
  return (
    <Screen title="Chapter revision" back={{ href: "/", label: "Home" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <RevisionBody />
      </Suspense>
    </Screen>
  );
}
