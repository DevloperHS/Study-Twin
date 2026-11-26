"use client";
import Link from "next/link";
import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { resumeHref } from "@/lib/assess";
import { lastLesson, type LastLesson } from "@/lib/progress";
import { useOpenRuns, useWhy } from "@/lib/queries-assess";
import { useChapters, useDue, useLearnerMap, useSubjects, STATE_LABEL, type ConceptState, type DueItem, type MapOut, type SubjectName } from "@/lib/queries";

const rowClass = "flex min-h-14 items-center justify-between border-t border-line py-3 text-lg";

function SubjectChapters({ subject, onFirst }: { subject: SubjectName; onFirst: (id: string) => void }) {
  const chapters = useChapters(subject);
  const first = chapters.data?.chapters[0]?.id;
  useEffect(() => {
    if (first) onFirst(first);
  }, [first, onFirst]);
  return (
    <section aria-labelledby={`s-${subject}`} className="mb-8">
      <h3 id={`s-${subject}`} className="m-0 mb-1 text-xl font-semibold">
        {subject}
      </h3>
      <QueryGate query={chapters} what={`${subject} chapters`}>
        {(data) =>
          data.chapters.length === 0 ? (
            <p className="m-0 border-t border-line pt-3 text-muted">No approved chapters for {subject} yet.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {data.chapters.map((c) => (
                <li key={c.id}>
                  <Link href={`/chapter?id=${c.id}`} className={rowClass}>
                    <span>{c.title}</span>
                    <span className="text-sm text-muted">{c.concept_count} topics</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryGate>
    </section>
  );
}

const RESUME: Record<string, string> = { topic_test: "topic test", diagnostic: "quick questions", root_check: "root check" };

/** Open runs, so a test stopped half way is one tap away (it resumes exactly where it stopped). */
function ResumeRuns() {
  const open = useOpenRuns();
  const runs = open.data?.runs ?? [];
  if (runs.length === 0) return null;
  return (
    <section aria-label="Unfinished" className="mb-8">
      {runs.map((r) => (
        <Link key={r.id} href={resumeHref(r)} className="flex min-h-14 items-center justify-between rounded-xl border border-black px-4 py-3 text-lg font-semibold">
          <span>Resume your {RESUME[r.kind]}</span>
          <span className="text-sm font-normal text-muted">
            {r.progress.done} of {r.progress.total} done
          </span>
        </Link>
      ))}
    </section>
  );
}

function DueRow({ item }: { item: DueItem }) {
  const [why, setWhy] = useState(false);
  const detail = useWhy(item.concept_id, why);
  const id = `why-${item.concept_id}`;
  return (
    <li data-testid="due-item" className="border-t border-line py-3">
      <Link href={`/lesson?c=${item.concept_id}`} className="flex min-h-11 items-center justify-between gap-3 text-lg">
        <span>{item.name}</span>
        <span className="text-sm font-semibold">{STATE_LABEL[item.state as ConceptState] ?? item.state}</span>
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={why}
          aria-controls={id}
          onClick={() => setWhy((w) => !w)}
          className="min-h-11 rounded-lg border border-black bg-white px-4 font-semibold"
        >
          Why this?
        </button>
        <Link href={`/practice?c=${item.concept_id}`} className="inline-flex min-h-11 items-center px-2 font-semibold underline underline-offset-4">
          Practise {item.name}
        </Link>
      </div>
      {why ? (
        <p id={id} data-testid="why-text" className="mb-0 mt-2 text-muted">
          {detail.data ? detail.data.reason : detail.isError ? "We could not load the reason. Try again later." : "Loading the reason…"}
        </p>
      ) : null}
    </li>
  );
}

function DueToday({ due }: { due: UseQueryResult<{ items: DueItem[] }> }) {
  return (
    <section aria-labelledby="due" className="mb-8">
      <h2 id="due" className="m-0 mb-2 text-xl font-semibold">
        Due today
      </h2>
      <QueryGate query={due} what="your revision list">
        {({ items }) =>
          items.length === 0 ? (
            <p className="m-0 border-t border-line pt-3 text-muted" data-testid="due-empty">
              Nothing is due. Revision opens once you finish a topic test.
            </p>
          ) : (
            <ul className="m-0 list-none p-0" data-testid="due-list">
              {items.map((i) => (
                <DueRow key={i.concept_id} item={i} />
              ))}
            </ul>
          )
        }
      </QueryGate>
    </section>
  );
}

function LearnerMap({ map }: { map: UseQueryResult<MapOut> }) {
  return (
    <section aria-labelledby="map" className="mb-8">
      <h2 id="map" className="m-0 mb-2 text-xl font-semibold">
        Your map
      </h2>
      <QueryGate query={map} what="your map">
        {({ concepts }) => {
          if (concepts.length === 0)
            return (
              <p className="m-0 border-t border-line pt-3 text-muted" data-testid="map-empty">
                Your map appears once a person has approved a chapter.
              </p>
            );
          const chapters = [...new Set(concepts.map((c) => c.chapter))];
          return (
            <div data-testid="learner-map">
              {chapters.map((ch) => (
                <div key={ch} className="mb-4">
                  <h3 className="m-0 mb-1 text-base font-semibold text-muted">{ch}</h3>
                  <ul className="m-0 list-none p-0">
                    {concepts
                      .filter((c) => c.chapter === ch)
                      .map((c) => (
                        <li key={c.concept_id} data-testid="map-row">
                          <Link href={`/lesson?c=${c.concept_id}`} className={`${rowClass} flex-wrap`}>
                            <span>{c.name}</span>
                            <span className="text-sm font-semibold">{STATE_LABEL[c.state as ConceptState] ?? c.state}</span>
                            {c.state !== "not_seen" && c.evidence_note ? <span className="basis-full text-sm text-muted">{c.evidence_note}</span> : null}
                          </Link>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          );
        }}
      </QueryGate>
    </section>
  );
}

function HomeBody() {
  const subjects = useSubjects();
  const due = useDue();
  const map = useLearnerMap();
  const [last, setLast] = useState<LastLesson | null>(null);
  const [firstChapter, setFirstChapter] = useState<string | null>(null);
  useEffect(() => setLast(lastLesson()), []);

  // Subjects, due today and the map load together, so the page does not jump while they arrive.
  if (subjects.isPending || due.isPending || map.isPending)
    return (
      <p role="status" className="my-8 min-h-48 text-muted">
        Loading your day…
      </p>
    );

  return (
    <QueryGate query={subjects} what="your subjects">
      {({ subjects: chosen }) => (
        <>
          <ResumeRuns />
          <DueToday due={due} />
          {chosen.length > 0 ? <LearnerMap map={map} /> : null}
          {chosen.length > 0 ? (
            <p className="mb-8 mt-0">
              <Link href="/diagnosis" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                See your diagnosis
              </Link>
            </p>
          ) : null}

          <section aria-labelledby="continue" className="mb-8">
            <h2 id="continue" className="m-0 mb-2 text-xl font-semibold">
              Continue
            </h2>
            <div className="rounded-xl border border-line p-5" data-testid="continue-card">
              {last ? (
                <>
                  <p className="m-0 text-sm text-muted">Where you stopped</p>
                  <p className="m-0 text-lg font-semibold">{last.name}</p>
                </>
              ) : chosen.length === 0 ? (
                <p className="m-0">Pick your subjects to get started.</p>
              ) : (
                <p className="m-0">Start with the first chapter below.</p>
              )}
            </div>
          </section>

          {chosen.length === 0 ? (
            <MainButton href="/welcome">Pick subjects</MainButton>
          ) : (
            <>
              <h2 className="m-0 mb-3 text-xl font-semibold">Your chapters</h2>
              {chosen.map((s) => (
                <SubjectChapters key={s} subject={s} onFirst={(id) => setFirstChapter((cur) => cur ?? id)} />
              ))}
              {last ? (
                <MainButton href={`/lesson?c=${last.conceptId}`}>Continue: {last.name}</MainButton>
              ) : firstChapter ? (
                <MainButton href={`/chapter?id=${firstChapter}`}>Start the first chapter</MainButton>
              ) : (
                <MainButton disabled note="Chapters appear here once a person has approved them.">
                  Nothing to continue yet
                </MainButton>
              )}
            </>
          )}
        </>
      )}
    </QueryGate>
  );
}

export default function HomePage() {
  return (
    <Screen title="Today">
      <HomeBody />
    </Screen>
  );
}
