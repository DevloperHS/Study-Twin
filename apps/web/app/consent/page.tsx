"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, ErrorBox, MainButton, OfflineNote, PHONE, Screen } from "@/components/app/ui";
import { readPickedSubjects } from "@/lib/subjects";
import { ApiError, api } from "@/src/lib/api";
import { currentSubject, setCurrentSubject } from "@/src/lib/current";
import { useLoad } from "@/src/lib/useLoad";

/** Consent (GET/POST /consent). The policy text comes only from the API. After agreeing, the subject is saved (PUT /subjects). */
export default function ConsentPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError>();
  const status = useLoad(async () => {
    const s = await api.consent();
    if (s.consented) await finish();
    return s;
  });

  async function finish() {
    const picked = readPickedSubjects()[0] ?? currentSubject().id;
    setCurrentSubject(picked);
    await api.setSubjects([picked]);
    router.replace("/home");
  }

  async function agree() {
    if (!status.data) return;
    setBusy(true);
    setErr(undefined);
    try {
      await api.giveConsent(status.data.policy.version);
      await finish();
    } catch (e) {
      const ae = e as ApiError;
      if (ae.code === "policy_version_mismatch") status.reload();
      setErr(ae);
      setBusy(false);
    }
  }

  const p = status.data?.policy;
  // Already agreed (the usual case after picking a subject): show nothing while the subject is saved
  // and Home opens, so the policy screen never flashes. It only appears when consent is still needed.
  if (!status.error && !(status.data && !status.data.consented)) return <div className={PHONE} aria-busy="true" />;
  return (
    <Screen
      title="Before you start"
      back="/subjects"
      footer={
        p && !status.data?.consented ? (
          <MainButton onClick={agree} disabled={busy}>
            {busy ? "Saving…" : "I agree"}
          </MainButton>
        ) : undefined
      }
    >
      <OfflineNote what="Consent" />
      {status.error && <ErrorBox error={status.error} retry={status.reload} />}
      {p && (
        <div className="flex flex-col gap-4">
          <p className="font-body text-[15px] leading-6 text-title">This is what Study Twin keeps, and why. Nothing else is stored.</p>
          <Card>
            <ul className="flex flex-col gap-3">
              {p.data_kept.map((d) => (
                <li key={d.item}>
                  <p className="font-display text-[15px] font-semibold text-title">{d.item}</p>
                  <p className="font-body text-sm leading-5 text-muted">{d.why}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card className="bg-page">
            <p className="font-display text-sm font-semibold text-brand">About AI</p>
            <p className="mt-1 font-body text-sm leading-5 text-title">{p.ai_notice}</p>
          </Card>
          <p className="font-body text-sm leading-5 text-muted">{p.rights_notice}</p>
          <p className="font-body text-xs text-muted">Policy version {p.version}</p>
          {err && <ErrorBox error={err} />}
        </div>
      )}
    </Screen>
  );
}
