"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, Chip, Confirm, ErrorBox, Loading, Muted, OfflineNote, Screen, SecondaryButton, Section } from "@/components/app/ui";
import { SUBJECTS, type SubjectId } from "@/lib/subjects";
import { ApiError, api, type S } from "@/src/lib/api";
import { setCurrentSubject } from "@/src/lib/current";
import { signOutEverywhere } from "@/src/lib/session";
import { wipeDevice } from "@/src/lib/wipe";
import { useLoad } from "@/src/lib/useLoad";

type Freq = S["PreferencesIn"]["question_frequency"];
const FREQ: { v: Freq; label: string }[] = [
  { v: "after_few_lines", label: "After a few lines" },
  { v: "after_each_topic", label: "After each topic" },
  { v: "after_section", label: "After each section" },
  { v: "off", label: "Off for now" },
];

/** Subjects (GET/PUT /subjects), question settings (GET/PUT /preferences), export (GET /me/export), delete (DELETE /me). */
export default function SettingsPage() {
  const router = useRouter();
  const subjects = useLoad(() => api.subjects());
  const prefs = useLoad(() => api.preferences());
  const [err, setErr] = useState<ApiError>();
  const [saved, setSaved] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [leave, setLeave] = useState(false);
  async function signOut() {
    setBusy(true);
    await signOutEverywhere();
    await wipeDevice();
    router.replace("/");
  }
  const [busy, setBusy] = useState(false);

  async function run(f: () => Promise<void>, ok: string) {
    setErr(undefined);
    setSaved("");
    try {
      await f();
      setSaved(ok);
    } catch (e) {
      setErr(e as ApiError);
    }
  }
  const chooseSubject = (id: SubjectId) =>
    run(async () => {
      subjects.setData(await api.setSubjects([id]));
      setCurrentSubject(id);
    }, "Subject saved.");
  const chooseFreq = (v: Freq) => run(async () => prefs.setData(await api.setPreferences(v)), "Question setting saved.");
  const exportData = () =>
    run(async () => {
      const data = await api.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "study-twin-my-data.json";
      a.click();
      URL.revokeObjectURL(url);
    }, "Your data was downloaded.");
  async function deleteAll() {
    setBusy(true);
    try {
      await api.deleteMe();
      await signOutEverywhere();
      await wipeDevice();
      router.replace("/");
    } catch (e) {
      setErr(e as ApiError);
      setBusy(false);
      setConfirm(false);
    }
  }

  const current = subjects.data?.subjects[0];
  return (
    <Screen title="Settings" back="/home">
      <OfflineNote what="Changing settings" />
      <p aria-live="polite" className="sr-only">{saved}</p>
      {saved && <p className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-brand">{saved}</p>}
      {err && <div className="mb-3"><ErrorBox error={err} /></div>}
      <Section title="Subject (one at a time)">
        {subjects.loading && <Loading />}
        {subjects.error && <ErrorBox error={subjects.error} retry={subjects.reload} />}
        {subjects.data && (
          <div role="radiogroup" aria-label="Subject" className="flex flex-wrap gap-2">
            {SUBJECTS.map((s) => (
              <Chip key={s.id} role="radio" aria-checked={current === s.id} aria-pressed={undefined} on={current === s.id} onClick={() => chooseSubject(s.id)}>
                {s.label}
              </Chip>
            ))}
          </div>
        )}
      </Section>
      <Section title="Questions while you learn">
        {prefs.loading && <Loading />}
        {prefs.error && <ErrorBox error={prefs.error} retry={prefs.reload} />}
        {prefs.data && (
          <>
            <div role="radiogroup" aria-label="How often to ask questions" className="flex flex-wrap gap-2">
              {FREQ.map((f) => (
                <Chip key={f.v} role="radio" aria-checked={prefs.data!.question_frequency === f.v} aria-pressed={undefined} on={prefs.data!.question_frequency === f.v} onClick={() => chooseFreq(f.v)}>
                  {f.label}
                </Chip>
              ))}
            </div>
            {prefs.data.off_until && <Muted>Questions are off until {new Date(prefs.data.off_until).toLocaleString()}; they turn back on after that.</Muted>}
          </>
        )}
      </Section>
      <Section title="Your data">
        <Card>
          <Muted>Download everything Study Twin keeps about you, as a file.</Muted>
          <SecondaryButton className="mt-3" onClick={exportData}>Download my data</SecondaryButton>
        </Card>
        <Card>
          <Muted>Using a shared phone or computer? Sign out to remove your notes, lessons and settings from this device. Your data stays safe on Study Twin.</Muted>
          <SecondaryButton className="mt-3" onClick={() => setLeave(true)}>Sign out of this phone</SecondaryButton>
        </Card>
        <Card>
          <Muted>Delete your account and everything linked to it. This cannot be undone.</Muted>
          <SecondaryButton className="mt-3 !border-[#b42318] !text-[#b42318]" onClick={() => setConfirm(true)}>Delete my data</SecondaryButton>
        </Card>
      </Section>
      <Confirm
        open={confirm}
        title="Delete everything?"
        body="Your answers, notes, settings and progress will be deleted from Study Twin. This cannot be undone."
        confirm={busy ? "Deleting…" : "Delete everything"}
        busy={busy}
        onConfirm={deleteAll}
        onClose={() => setConfirm(false)}
      />
      <Confirm
        open={leave}
        title="Sign out of this phone?"
        body="Everything Study Twin saved on this device is removed. Note: Study Twin has no password sign-in yet, so you cannot come back to this account from another phone."
        confirm={busy ? "Signing out…" : "Sign out"}
        busy={busy}
        onConfirm={signOut}
        onClose={() => setLeave(false)}
      />
    </Screen>
  );
}
