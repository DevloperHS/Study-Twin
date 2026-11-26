"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { MathText } from "@/components/MathText";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { apiFetch } from "@/lib/api";
import type { components } from "@/lib/api/schema";
import { confidenceChoices, type Confidence } from "@/lib/assess";
import { useConcept, useLesson } from "@/lib/queries";

type Outcome = components["schemas"]["ReviewOutcome"];
const opt = (on: boolean) => `flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border px-3 text-center focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-black ${on ? "border-2 border-black" : "border-line"}`;

function Choice({ name, label, value, on, set }: { name: string; label: string; value: string; on: boolean; set: () => void }) {
  return (
    <label className={`${opt(on)} relative`}>
      <input type="radio" name={name} value={value} checked={on} onChange={set} className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0" />
      {label}
    </label>
  );
}

function PracticeBody() {
  const id = useSearchParams().get("c");
  const qc = useQueryClient();
  const concept = useConcept(id);
  const lesson = useLesson(id);
  const [correct, setCorrect] = useState<boolean | null>(null);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const save = useMutation({
    mutationFn: () => apiFetch<Outcome>("/api/v1/revision/review", { method: "POST", body: { concept_id: id, correct, confidence } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["due"] });
      void qc.invalidateQueries({ queryKey: ["learner-map"] });
    },
  });
  if (!id) return <p className="my-8">Pick a due topic on Today to practise it.</p>;
  const problem =
    lesson.data?.blocks.find((b) => /problem|numerical|example/.test(b.kind)) ?? lesson.data?.blocks[0];
  const done = save.data;
  return (
    <QueryGate query={lesson} what="the practice">
      {() => (
        <>
          <h2 className="m-0 mb-1 text-xl font-semibold">{concept.data?.name ?? "Practise"}</h2>
          <p data-testid="practice-honesty" className="mt-0 text-sm text-muted">
            You mark this yourself, so it only tells the app when to bring the topic back. The graded check is the topic test.
          </p>
          {problem ? (
            <p className="whitespace-pre-line rounded-lg border border-line p-4">
              <MathText text={problem.body} />
            </p>
          ) : null}
          {done ? (
            <p data-testid="next-review" role="status" className="m-0 text-lg">
              Saved. Next review: {new Date(done.next_review_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}.
            </p>
          ) : (
            <>
              <div role="radiogroup" aria-label="How did it go?" className="mb-4 flex gap-2">
                <Choice name="result" label="I got it" value="yes" on={correct === true} set={() => setCorrect(true)} />
                <Choice name="result" label="I did not get it" value="no" on={correct === false} set={() => setCorrect(false)} />
              </div>
              <div role="radiogroup" aria-label="How sure are you?" className="mb-4 flex flex-wrap gap-2">
                {confidenceChoices.map((c) => (
                  <Choice key={c.value} name="confidence" label={c.label} value={c.value} on={confidence === c.value} set={() => setConfidence(c.value)} />
                ))}
              </div>
              {save.error ? <p role="alert">{save.error.message}</p> : null}
            </>
          )}
          {done ? (
            <MainButton href="/">Back to Today</MainButton>
          ) : (
            <MainButton onClick={() => save.mutate()} disabled={correct === null || !confidence} busy={save.isPending}>
              Save result
            </MainButton>
          )}
        </>
      )}
    </QueryGate>
  );
}

export default function PracticePage() {
  return (
    <Screen title="Practise" back={{ href: "/", label: "Home" }}>
      <Suspense fallback={<p role="status">Loading…</p>}>
        <PracticeBody />
      </Suspense>
    </Screen>
  );
}
