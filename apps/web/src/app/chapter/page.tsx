"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { STATE_LABEL, useChapter, useConceptState, useLearnerMap } from "@/lib/queries";

const rowClass = "flex min-h-14 items-center justify-between gap-3 border-t border-line py-3";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = `h-${title.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="m-0 mb-1 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function PrereqState({ id }: { id: string }) {
  const s = useConceptState(id);
  // No learner record yet means nothing has been seen.
  const label = s.data ? STATE_LABEL[s.data.state] : "Not seen";
  return (
    <span className="text-sm font-semibold" data-testid="prereq-state">
      {label}
    </span>
  );
}

/** The revision set is keyed by the chapter name the learner model stores on its concepts, so it is read from the map. */
function ChapterChecks({ id, chapterTitle, concepts, subject }: { id: string; chapterTitle: string; concepts: string[]; subject: string }) {
  const map = useLearnerMap();
  if (map.isPending) return <p className="m-0 min-h-14 border-t border-line py-3 text-muted">Loading…</p>;
  const name = encodeURIComponent(map.data?.concepts.find((k) => concepts.includes(k.concept_id))?.chapter ?? chapterTitle);
  const sub = encodeURIComponent(subject);
  return (
    <>
      <Link href={`/diagnostic?chapter=${name}&subject=${sub}&cid=${id}`} className={rowClass}>
        Start with 3 quick questions
      </Link>
      <Link href={`/revision?chapter=${name}&subject=${sub}`} className={rowClass}>
        Revise this chapter
      </Link>
    </>
  );
}

function ChapterBody() {
  const id = useSearchParams().get("id");
  const chapter = useChapter(id);
  return (
    <QueryGate query={chapter} what="the chapter">
      {(c) => (
        <>
          <p className="mt-0 text-sm text-muted">Reviewed by a person</p>
          <Section title="What it covers">
            <p className="m-0">{c.covers}</p>
          </Section>
          <Section title="Why it matters">
            <p className="m-0">{c.why_it_matters}</p>
          </Section>
          <Section title="What you need first">
            {c.prerequisites.length === 0 ? (
              <p className="m-0 text-muted">Nothing. You can start here.</p>
            ) : (
              <>
                <ul className="m-0 list-none p-0">
                  {c.prerequisites.map((p) => (
                    <li key={p.concept_id} className={rowClass}>
                      <span>{p.name}</span>
                      <PrereqState id={p.concept_id} />
                    </li>
                  ))}
                </ul>
                <p className="mb-0 mt-2 text-sm text-muted">Your state for each one comes from your answers. It stays Not seen until you take a topic test.</p>
              </>
            )}
          </Section>
          <Section title="Check where you are">
            <ChapterChecks id={c.id} chapterTitle={c.title} concepts={c.concepts.map((k) => k.id)} subject={c.subject} />
          </Section>
          <Section title="Topics in this chapter">
            <ol className="m-0 list-none p-0">
              {c.concepts.map((k, i) => (
                <li key={k.id}>
                  <Link href={`/lesson?c=${k.id}`} className={rowClass}>
                    <span>
                      {i + 1}. {k.name}
                    </span>
                    <span className="text-sm text-muted">Level {k.difficulty}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Where it leads">
            <p className="m-0">{c.leads_to_text}</p>
            {c.leads_to.length > 0 ? (
              <ul className="mb-0 mt-2 list-none p-0">
                {c.leads_to.map((l) => (
                  <li key={l.chapter_id}>
                    <Link href={`/chapter?id=${l.chapter_id}`} className={rowClass}>
                      {l.title}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
          {c.concepts[0] ? <MainButton href={`/lesson?c=${c.concepts[0].id}`}>Start: {c.concepts[0].name}</MainButton> : null}
        </>
      )}
    </QueryGate>
  );
}

export default function ChapterPage() {
  return (
    <Screen title="Chapter" back={{ href: "/", label: "Home" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <ChapterBody />
      </Suspense>
    </Screen>
  );
}
