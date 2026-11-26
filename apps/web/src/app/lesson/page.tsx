"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useState } from "react";
import { BlockCard, type Target } from "@/components/BlockCard";
import { ExplainSheet } from "@/components/ExplainSheet";
import { InlineCheck } from "@/components/InlineCheck";
import { Refreshers } from "@/components/Refreshers";
import { frequencyNote, inlineCheckpoints } from "@/lib/assess";
import { useOnline } from "@/lib/online";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { markTopicCompleted } from "@/lib/milestone";
import { rememberLesson } from "@/lib/progress";
import { useChapter, useConcept, useLesson, usePreferences } from "@/lib/queries";

function LessonBody() {
  const router = useRouter();
  const id = useSearchParams().get("c");
  const concept = useConcept(id);
  const lesson = useLesson(id);
  const chapter = useChapter(concept.data?.chapter_id ?? null);
  const [target, setTarget] = useState<Target | null>(null);

  useEffect(() => {
    if (id && concept.data) rememberLesson({ conceptId: id, name: concept.data.name });
  }, [id, concept.data]);

  const concepts = chapter.data?.concepts ?? [];
  const at = concepts.findIndex((c) => c.id === id);
  const next = at >= 0 ? concepts[at + 1] : undefined;
  const online = useOnline();
  const [offlineTest, setOfflineTest] = useState(false);
  const prefs = usePreferences();
  const frequency = prefs.data?.question_frequency ?? "after_each_topic";
  const checkpoints = inlineCheckpoints(frequency, lesson.data?.blocks.length ?? 0, at >= 0 && !next);

  function finish() {
    markTopicCompleted();
    if (next) router.push(`/lesson?c=${next.id}`);
    else if (concept.data) router.push(`/chapter?id=${concept.data.chapter_id}`);
    else router.push("/");
  }

  return (
    <QueryGate query={lesson} what="the lesson">
      {(data) => (
        <>
          {concept.data ? <h2 className="m-0 mb-1 text-xl font-semibold">{concept.data.name}</h2> : null}
          <p className="mb-1 mt-0 text-sm text-muted" data-testid="reviewed-label">
            {data.reviewed_by_person ? "Reviewed by a person" : "Not yet reviewed"}
          </p>
          <p className="mb-4 mt-0 text-sm text-muted">Tap any word or formula to ask about it.</p>
          {frequency === "off" ? (
            <p className="mb-4 mt-0 text-sm" data-testid="frequency-note">
              {frequencyNote("off")}
            </p>
          ) : null}
          <Refreshers conceptId={data.concept_id} />
          {data.blocks.length === 0 ? (
            <p className="border-t border-line pt-4 text-muted">This topic has no lesson blocks yet.</p>
          ) : (
            data.blocks.map((b, i) => (
              <Fragment key={b.id}>
                <BlockCard block={b} index={i} conceptId={data.concept_id} onSelect={setTarget} />
                {checkpoints.includes(i + 1) ? <InlineCheck conceptId={data.concept_id} /> : null}
              </Fragment>
            ))
          )}
          <div className="mb-4 mt-6">
            <button
              type="button"
              onClick={() => (online ? (markTopicCompleted(), router.push(`/test?concept=${data.concept_id}`)) : setOfflineTest(true))}
              className="min-h-11 rounded-lg border border-black bg-white px-4 font-semibold"
            >
              Mark topic complete
            </button>
            <p className="mb-0 mt-2 text-sm text-muted">Then take the topic test. It needs internet.</p>
            {offlineTest && !online ? (
              <p role="alert" data-testid="needs-internet" className="mb-0 mt-2 rounded-lg border border-line p-3">
                Tests need internet. Your lesson stays here; come back online to take the test.
              </p>
            ) : null}
          </div>
          <ExplainSheet
            target={target}
            blocks={data.blocks}
            conceptId={data.concept_id}
            onClose={() => {
              const t = target;
              setTarget(null);
              if (t) document.getElementById(`block-${t.block.id}`)?.focus({ preventScroll: true });
            }}
          />
          <MainButton onClick={finish}>{next ? `Finish and go to: ${next.name}` : "Finish this topic"}</MainButton>
        </>
      )}
    </QueryGate>
  );
}

export default function LessonPage() {
  return (
    <Screen title="Lesson" back={{ href: "/", label: "Home" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <LessonBody />
      </Suspense>
    </Screen>
  );
}
