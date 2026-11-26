"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { apiFetch } from "@/lib/api";
import { STATE_LABEL, useLearnerMap, type ConceptState } from "@/lib/queries";
import { useDiagnosis, type BeliefItem, type Diagnosis } from "@/lib/queries-assess";

const level = (c: number) => (c < 0.4 ? "low" : c < 0.7 ? "medium" : "high");
const STATUS: Record<BeliefItem["status"], string> = {
  hypothesis: "Hypothesis (one wrong answer so far)",
  confirmed: "Confirmed by different questions",
  resolved: "Resolved (you answered it right since)",
  challenged: "Challenged by you",
};

function Challenged() {
  return (
    <p data-testid="challenged" role="status" className="mb-0 mt-2 text-sm">
      Challenged. A person will review this. Until then it stays marked as challenged.
    </p>
  );
}

function BeliefCard({ b, testId }: { b: BeliefItem; testId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const send = useMutation({
    mutationFn: () => apiFetch(`/api/v1/diagnosis/beliefs/${b.id}/challenge`, { method: "POST", body: { reason: reason.trim() } }),
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["diagnosis"] });
    },
  });
  return (
    <li data-testid={testId} className="border-t border-line py-4">
      <p className="m-0 font-semibold">{b.concept_name}</p>
      <p className="m-0">{b.text}</p>
      <p className="mb-0 mt-1 text-sm text-muted">
        {STATUS[b.status]} · Confidence {level(b.confidence)} ·{" "}
        <span data-testid="evidence-count">Evidence: {b.evidence_count} {b.evidence_count === 1 ? "question" : "questions"}</span>
      </p>
      {b.status === "challenged" ? <Challenged /> : null}
      {b.can_challenge && b.status !== "challenged" ? (
        open ? (
          <form
            className="mt-2 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) send.mutate();
            }}
          >
            <label className="flex flex-col gap-1 font-medium">
              Why do you disagree?
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
                rows={3}
                className="rounded-lg border border-black px-3 py-2 text-base"
              />
            </label>
            {send.error ? <p role="alert" className="m-0">{send.error.message}</p> : null}
            <div>
              <button type="submit" disabled={send.isPending || !reason.trim()} className="min-h-11 rounded-lg border border-black bg-white px-4 font-semibold disabled:text-muted">
                {send.isPending ? "Sending…" : "Send my reason"}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="mt-1 min-h-11 rounded-lg border border-black bg-white px-4 font-semibold">
            I disagree
          </button>
        )
      ) : null}
    </li>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="m-0 mb-1 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const none = (text: string) => <p className="m-0 border-t border-line pt-3 text-muted">{text}</p>;

function Body({ d }: { d: Diagnosis }) {
  const map = useLearnerMap();
  const carried = map.data?.concepts.filter((c) => c.carried_forward) ?? [];
  const failedTwice = d.weak_concepts.find((w) => w.evidence_count >= 2);
  const empty = d.weak_concepts.length + d.wrong_beliefs.length + d.number_mistakes.length === 0;
  return (
    <>
      <p className="mt-0 text-muted">
        This is what your answers may say. It is evidence, not a verdict, and you can disagree with any of it.
      </p>
      {empty ? none("There is no evidence yet. It appears after you take a topic test.") : null}
      <Section id="weak" title="Concepts that may be weak">
        {d.weak_concepts.length === 0 ? none("None so far.") : (
          <ul className="m-0 list-none p-0">
            {d.weak_concepts.map((w) => (
              <li key={w.concept_id} data-testid="weak-concept" className="border-t border-line py-4">
                <p className="m-0 flex justify-between gap-3 font-semibold">
                  <span>{w.name}</span>
                  <span>{STATE_LABEL[w.state as ConceptState] ?? w.state}</span>
                </p>
                <p className="m-0">{w.text}</p>
                <p className="mb-0 mt-1 text-sm text-muted">
                  Confidence {level(w.confidence)} · <span data-testid="evidence-count">Evidence: {w.evidence_count} {w.evidence_count === 1 ? "answer" : "answers"}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section id="beliefs" title="Ideas that may be wrong">
        {d.wrong_beliefs.length === 0 ? none("None so far.") : <ul className="m-0 list-none p-0">{d.wrong_beliefs.map((b) => <BeliefCard key={b.id} b={b} testId="belief" />)}</ul>}
      </Section>
      <Section id="numbers" title="Number mistakes">
        {d.number_mistakes.length === 0 ? none("None so far.") : <ul className="m-0 list-none p-0">{d.number_mistakes.map((b) => <BeliefCard key={b.id} b={b} testId="number-mistake" />)}</ul>}
      </Section>
      <Section id="carried" title="Carried forward">
        <div data-testid="carried-map">
          {carried.length === 0 ? none("Nothing is carried forward.") : (
            <ul className="m-0 list-none p-0">
              {carried.map((c) => (
                <li key={c.concept_id} className="border-t border-line py-3">
                  <p className="m-0 font-semibold">{c.name}</p>
                  <p className="m-0 text-sm text-muted">{c.evidence_note}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>
      {failedTwice ? <MainButton href={`/root-cause?concept=${failedTwice.concept_id}`}>Find the root of: {failedTwice.name}</MainButton> : <MainButton href="/">Back to Today</MainButton>}
    </>
  );
}

export default function DiagnosisPage() {
  const q = useDiagnosis();
  return (
    <Screen title="Diagnosis" back={{ href: "/", label: "Home" }}>
      <QueryGate query={q} what="your diagnosis">
        {(d) => <Body d={d} />}
      </QueryGate>
    </Screen>
  );
}
