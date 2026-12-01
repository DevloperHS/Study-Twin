"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/src/lib/api";
import { topicTestHref } from "@/src/lib/assess";
import { useLoad } from "@/src/lib/useLoad";
import { stateInfo } from "./ProgressScreen";
import { ReportSheet } from "./ReportSheet";
import { Card, ErrorBox, Loading, MainButton, Muted, OfflineNote, Screen, Section } from "./ui";
import { WalkCard } from "./WalkCard";

/** One topic in the learner model (GET /learner/concepts/{id}) and its prerequisite check (root cause walk). */
export function LearnerConceptScreen({ conceptId }: { conceptId: string }) {
  const c = useLoad(() => api.learnerConcept(conceptId), [conceptId]);
  const [report, setReport] = useState(false);
  const st = c.data ? stateInfo(c.data.state) : undefined;
  return (
    <Screen title={c.data?.name || "Topic"} back="/progress" footer={c.data ? <MainButton href={`/learn/concept/${conceptId}`}>Open lesson</MainButton> : undefined}>
      <OfflineNote what="Progress" />
      {c.loading && <Loading />}
      {c.error && <ErrorBox error={c.error} retry={c.reload} />}
      {c.data && st && (
        <>
          <Card className="mb-6">
            <span className={`inline-flex rounded-full px-3 py-1 font-display text-xs font-semibold ${st.cls}`}>{st.label}</span>
            <p className="mt-2 font-body text-sm leading-5 text-title">{c.data.evidence_note}</p>
            <p className="mt-1 font-body text-xs text-muted">
              {c.data.evidence_count} answer{c.data.evidence_count === 1 ? "" : "s"}, {c.data.wrong_count} wrong. How sure this estimate is: {c.data.estimate_confidence}.
              {c.data.last_practised_at ? ` Last practised ${new Date(c.data.last_practised_at).toLocaleDateString()}.` : ""}
            </p>
          </Card>
          {c.data.beliefs.length > 0 && (
            <Section title="Possible wrong ideas">
              {c.data.beliefs.map((b) => (
                <Card key={b.belief_key}>
                  <p className="font-body text-sm text-title">{b.hypothesis}</p>
                  <p className="mt-1 font-body text-xs text-muted">Based on {b.evidence_count} answers. Status: {b.status}.</p>
                </Card>
              ))}
            </Section>
          )}
          <RootCause conceptId={conceptId} />
          <Link href={topicTestHref(conceptId)} className="mb-2 flex min-h-11 items-center font-display text-sm font-medium text-brand underline">
            Take the topic test
          </Link>
          <button type="button" onClick={() => setReport(true)} className="min-h-11 cursor-pointer border-0 bg-transparent p-0 font-body text-sm text-muted underline">Report a problem with this</button>
          {report && <ReportSheet target={{ type: "diagnosis", id: conceptId, label: c.data.name }} onClose={() => setReport(false)} />}
        </>
      )}
    </Screen>
  );
}

/**
 * After two wrong tries the API walks back through prerequisites to find where the gap starts.
 * Earlier topics that still need a check are tested by the root-check run (see WalkCard).
 */
function RootCause({ conceptId }: { conceptId: string }) {
  const w = useLoad(() => api.rootCause(conceptId), [conceptId]);
  if (w.loading) return null;
  if (w.error) {
    if (w.error.code === "not_failed_twice")
      return (
        <Section title="Checking earlier topics">
          <Muted>{w.error.message}</Muted>
        </Section>
      );
    return (
      <Section title="Checking earlier topics">
        <ErrorBox error={w.error} retry={w.reload} />
      </Section>
    );
  }
  if (!w.data) return null;
  return (
    <Section title="Checking earlier topics">
      <WalkCard conceptId={conceptId} walk={w.data} />
    </Section>
  );
}
