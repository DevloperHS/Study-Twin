"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { SubjectPicker } from "@/components/SubjectPicker";
import { apiFetch } from "@/lib/api";
import { keys, useConsent, useSubjects, type ConsentStatus, type SubjectName } from "@/lib/queries";

function ConsentStep({ status }: { status: ConsentStatus }) {
  const qc = useQueryClient();
  const [agreed, setAgreed] = useState(false);
  const accept = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/consent", {
        method: "POST",
        body: { policy_version: status.policy.version, ai_processing_acknowledged: true },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.consent }),
  });
  const p = status.policy;
  return (
    <>
      <p className="mt-0 text-muted">Before anything is saved, here is what we keep and why. It is short.</p>
      <ul className="m-0 list-none p-0">
        {p.data_kept.map((d) => (
          <li key={d.item} className="border-t border-line py-4">
            <p className="m-0 font-semibold">{d.item}</p>
            <p className="m-0 text-muted">{d.why}</p>
          </li>
        ))}
      </ul>
      <section className="border-t border-line py-4" aria-labelledby="ai-notice">
        <h2 id="ai-notice" className="m-0 text-lg font-semibold">
          AI answers
        </h2>
        <p className="m-0 mt-1" data-testid="ai-notice">
          {p.ai_notice}
        </p>
      </section>
      <section className="border-t border-line py-4" aria-labelledby="your-rights">
        <h2 id="your-rights" className="m-0 text-lg font-semibold">
          Your rights
        </h2>
        <p className="m-0 mt-1">{p.rights_notice}</p>
      </section>
      <label className="flex min-h-11 items-start gap-3 border-t border-line pt-4">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-1.5 h-6 w-6 shrink-0 accent-black"
        />
        <span>I have read this, and I understand AI answers are made by Google Gemini and what I send may be used by Google.</span>
      </label>
      {accept.error ? (
        <p role="alert" className="mt-3">
          {accept.error.message}
        </p>
      ) : null}
      <MainButton onClick={() => accept.mutate()} disabled={!agreed} busy={accept.isPending} note={!agreed ? "Tick the box above to continue." : undefined}>
        I agree
      </MainButton>
    </>
  );
}

function SubjectsStep() {
  const router = useRouter();
  const qc = useQueryClient();
  const subjects = useSubjects();
  const [chosen, setChosen] = useState<SubjectName[]>([]);
  useEffect(() => {
    if (subjects.data) setChosen(subjects.data.subjects);
  }, [subjects.data]);
  const save = useMutation({
    mutationFn: () => apiFetch("/api/v1/subjects", { method: "PUT", body: { subjects: chosen } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.subjects });
      router.replace("/");
    },
  });
  return (
    <QueryGate query={subjects} what="your subjects">
      {() => (
        <>
          <p className="mt-0 text-muted">Pick what you study. You can change this any time in Settings.</p>
          <SubjectPicker value={chosen} onChange={setChosen} />
          {save.error ? (
            <p role="alert" className="mt-3">
              {save.error.message}
            </p>
          ) : null}
          <MainButton onClick={() => save.mutate()} disabled={chosen.length === 0} busy={save.isPending} note={chosen.length === 0 ? "Pick at least one subject." : undefined}>
            Continue
          </MainButton>
        </>
      )}
    </QueryGate>
  );
}

export default function WelcomePage() {
  return (
    <Screen title="Welcome" needConsent={false} showNav={false}>
      <WelcomeBody />
    </Screen>
  );
}

function WelcomeBody() {
  const consent = useConsent();
  return (
    <QueryGate query={consent} what="the consent text">
      {(status) => (status.consented ? <SubjectsStep /> : <ConsentStep status={status} />)}
    </QueryGate>
  );
}
