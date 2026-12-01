"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { useCurrentSubject } from "@/src/lib/current";
import { useLoad } from "@/src/lib/useLoad";
import { ReportSheet } from "./ReportSheet";
import { Card, Empty, ErrorBox, Loading, OfflineNote, Screen, Section, SecondaryButton } from "./ui";

const STATES: { v: S["ConceptState"]; label: string; cls: string }[] = [
  { v: "shaky", label: "Shaky", cls: "bg-[#fdecea] text-[#8a1c12]" },
  { v: "not_seen", label: "Not seen", cls: "bg-chip text-chip-label" },
  { v: "understood", label: "Understood", cls: "bg-page text-brand" },
  { v: "solid", label: "Solid", cls: "bg-brand text-white" },
];
export const stateInfo = (v: string) => STATES.find((s) => s.v === v) ?? STATES[1];

/** Learner map (GET /learner/map) and diagnosis (GET /diagnosis). No points, streaks or badges: just where each topic stands. */
export function ProgressScreen() {
  const subject = useCurrentSubject();
  const map = useLoad(() => api.learnerMap(), []);
  const diag = useLoad(() => api.diagnosis(), []);
  const concepts = (map.data?.concepts ?? []).filter((c) => !subject || c.subject === subject.slug);

  return (
    <Screen title="Progress" back="/home">
      <OfflineNote what="Progress" />
      <Section title="Where each topic stands">
        {map.loading && <Loading />}
        {map.error && <ErrorBox error={map.error} retry={map.reload} />}
        {map.data && concepts.length === 0 && <Empty title="No topics yet">Topics appear here once lessons are available.</Empty>}
        {STATES.map((st) => {
          const list = concepts.filter((c) => c.state === st.v);
          if (!list.length) return null;
          return (
            <div key={st.v}>
              <h3 className="mb-2 font-display text-sm font-semibold text-title">
                {st.label} <span className="font-body font-normal text-muted">({list.length})</span>
              </h3>
              <ul className="flex flex-col gap-2">
                {list.map((c) => (
                  <li key={c.concept_id}>
                    <Link href={`/progress/concept/${c.concept_id}`} className="press flex min-h-12 items-center justify-between gap-2 rounded-2xl border-2 border-chip px-4 py-2">
                      <span className="min-w-0">
                        <span className="block font-display text-sm font-semibold text-title">{c.name}</span>
                        <span className="block font-body text-xs text-muted">{c.evidence_note}</span>
                      </span>
                      <span className={`shrink-0 rounded-full px-3 py-1 font-display text-xs font-semibold ${st.cls}`}>{st.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </Section>

      <Section title="What to work on">
        {diag.loading && <Loading />}
        {diag.error && <ErrorBox error={diag.error} retry={diag.reload} />}
        {diag.data && !diag.data.weak_concepts.length && !diag.data.wrong_beliefs.length && !diag.data.number_mistakes.length && (
          <Empty title="Nothing found yet">This fills in as you answer questions.</Empty>
        )}
        {diag.data?.weak_concepts.map((w) => (
          <Link key={w.concept_id} href={`/progress/concept/${w.concept_id}`} className="press block rounded-3xl border-2 border-chip p-4">
            <span className="block font-display text-[15px] font-semibold text-title">{w.name}</span>
            <span className="mt-1 block font-body text-sm leading-5 text-title">{w.text}</span>
          </Link>
        ))}
        {diag.data && [...diag.data.wrong_beliefs, ...diag.data.number_mistakes].map((b) => <BeliefCard key={b.id} b={b} onChanged={diag.reload} />)}
      </Section>
    </Screen>
  );
}

/** A suspected wrong idea, with its evidence; the student can say "that's not what I think" (challenge). */
export function BeliefCard({ b, onChanged }: { b: S["BeliefItem"]; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<ApiError>();
  const [done, setDone] = useState(false);
  const [report, setReport] = useState(false);
  return (
    <Card>
      <p className="font-display text-xs font-semibold tracking-[0.06em] text-brand uppercase">{b.kind === "number_mistake" ? "Number mistake" : "Possible wrong idea"} · {b.concept_name}</p>
      <p className="mt-1 font-body text-sm leading-5 text-title">{b.text}</p>
      <p className="mt-1 font-body text-xs text-muted">Based on {b.evidence_count} answer{b.evidence_count === 1 ? "" : "s"}. Status: {b.status}.</p>
      {b.can_challenge && !done && !open && <SecondaryButton className="mt-3" onClick={() => setOpen(true)}>{"That's not what I think"}</SecondaryButton>}
      {open && !done && (
        <div className="mt-3">
          <label className="block font-body text-sm text-title">
            Tell us why
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} className="mt-1 block w-full rounded-xl border-2 border-chip p-3 font-body text-[15px]" />
          </label>
          {err && <div className="mt-2"><ErrorBox error={err} /></div>}
          <button
            type="button"
            disabled={reason.trim().length < 3}
            onClick={async () => {
              try {
                await api.challengeBelief(b.id, reason.trim());
                setDone(true);
                onChanged?.();
              } catch (e) {
                setErr(e as ApiError);
              }
            }}
            className="press mt-2 min-h-12 w-full cursor-pointer rounded-[24px] border-0 bg-brand font-display text-base font-medium text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            Send
          </button>
        </div>
      )}
      {done && <p role="status" className="mt-2 font-body text-sm text-title">Thanks. This will be checked again with your next answers.</p>}
      <button type="button" onClick={() => setReport(true)} className="mt-2 min-h-11 cursor-pointer border-0 bg-transparent p-0 font-body text-sm text-muted underline">Report a problem</button>
      {report && <ReportSheet target={{ type: "diagnosis", id: b.id, label: b.concept_name }} onClose={() => setReport(false)} />}
    </Card>
  );
}

