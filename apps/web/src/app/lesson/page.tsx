"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BlockCard, type Target } from "@/components/BlockCard";
import { ExplainSheet } from "@/components/ExplainSheet";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { markTopicCompleted } from "@/lib/milestone";
import { rememberLesson } from "@/lib/progress";
import { useChapter, useConcept, useLesson } from "@/lib/queries";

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
          {data.blocks.length === 0 ? (
            <p className="border-t border-line pt-4 text-muted">This topic has no lesson blocks yet.</p>
          ) : (
            data.blocks.map((b, i) => <BlockCard key={b.id} block={b} index={i} conceptId={data.concept_id} onSelect={setTarget} />)
          )}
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
