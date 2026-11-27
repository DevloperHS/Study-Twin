"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";
import { stateInfo } from "./ProgressScreen";
import { ReportSheet } from "./ReportSheet";
import { Card, ErrorBox, Loading, MainButton, Muted, OfflineNote, Screen, Section, SecondaryButton } from "./ui";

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
          <button type="button" onClick={() => setReport(true)} className="min-h-11 cursor-pointer border-0 bg-transparent p-0 font-body text-sm text-muted underline">Report a problem with this</button>
          {report && <ReportSheet target={{ type: "diagnosis", id: conceptId, label: c.data.name }} onClose={() => setReport(false)} />}
        </>
      )}
    </Screen>
  );
}

/** After two wrong tries the API walks back through prerequisites to find where the gap starts. */
function RootCause({ conceptId }: { conceptId: string }) {
  const w = useLoad(() => api.rootCause(conceptId), [conceptId]);
  const [view, setView] = useState<S["WalkView"]>();
  const [err, setErr] = useState<ApiError>();
  const v = view ?? w.data;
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
  if (!v) return null;
  const choose = async (choice: S["ChoiceIn"]["choice"]) => {
    try {
      setView(await api.chooseRootCause(conceptId, choice));
    } catch (e) {
      setErr(e as ApiError);
    }
  };
  return (
    <Section title="Checking earlier topics">
      <Card>
        <p className="font-body text-sm leading-5 text-title">{v.message}</p>
        {v.chain.length > 0 && <p className="mt-2 font-body text-xs text-muted">Path: {v.chain.map((x) => x.name).join(" → ")}</p>}
        {v.root && (
          <Link href={`/learn/concept/${v.root.concept_id}`} className="mt-2 inline-flex min-h-11 items-center font-display text-sm font-medium text-brand underline">
            Where it starts: {v.root.name}
          </Link>
        )}
        {!v.complete && (
          <div className="mt-3">
            <MainButton href={`/root-check?concept=${conceptId}`}>Start the short checks</MainButton>
          </div>
        )}
        {v.complete && v.root && !v.choice && (
          <div className="mt-3 flex flex-col gap-2">
            <MainButton onClick={() => choose("fix_root_now")}>Fix {v.root.name} first</MainButton>
            <SecondaryButton onClick={() => choose("carry_on")}>Carry on with this topic</SecondaryButton>
          </div>
        )}
        {v.choice && <p role="status" className="mt-2 font-body text-sm text-title">{v.choice === "fix_root_now" ? "Okay, start with the earlier topic." : "Okay, carry on."}</p>}
        {err && <div className="mt-2"><ErrorBox error={err} /></div>}
      </Card>
    </Section>
  );
}
