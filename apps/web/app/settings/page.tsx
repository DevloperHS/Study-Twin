"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Card, CardLink, Chip, Confirm, ErrorBox, Loading, Muted, OfflineNote, Screen, SecondaryButton, Section } from "@/components/app/ui";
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
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    await signOutEverywhere();
    await wipeDevice();
    router.replace("/");
  }

  // Quick taps on a setting are sent one after another (never in parallel), so the server ends on the last
  // choice; and only the last tap's answer is shown, so the screen ends on it too.
  const seq = useRef({ subject: 0, freq: 0 });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inOrder = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = queue.current.catch(() => {}).then(f);
    queue.current = p;
    return p;
  };
  async function run(f: () => Promise<void>, ok: string) {
    setErr(undefined);
    setSaved("");
    try {
      await f();
      setSaved(ok);
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "That did not work. Please try again."));
    }
  }
  const chooseSubject = (id: SubjectId) => {
    const n = ++seq.current.subject;
    return run(async () => {
      const res = await inOrder(() => api.setSubjects([id]));
      if (n !== seq.current.subject) return;
      subjects.setData(res);
      setCurrentSubject(id);
    }, "Subject saved.");
  };
  const chooseFreq = (v: Freq) => {
    const n = ++seq.current.freq;
    return run(async () => {
      const res = await inOrder(() => api.setPreferences(v));
      if (n === seq.current.freq) prefs.setData(res);
    }, "Question setting saved.");
  };
  const saveFile = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Safari and Firefox start the download after click() returns; revoking at once can cancel it.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const exportData = () =>
    run(async () => {
      const data = await api.exportData();
      saveFile(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), "study-twin-my-data.json");
    }, "Your data was downloaded.");
  const exportPdf = () =>
    run(async () => {
      const data = await api.exportData();
      const { buildPdf } = await import("@/src/lib/pdfExport");
      saveFile(await buildPdf(data), "study-twin-my-data.pdf");
    }, "Your data was downloaded as a PDF.");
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
      {saved && <p className="motion-enter mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-brand">{saved}</p>}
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
        <CardLink href="/settings/learning-style" title="Your Learning Style" sub="What Study Twin has noted about how you study" />
        <Card>
          <Muted>Download everything Study Twin keeps about you, as a file.</Muted>
          <div className="mt-3 flex flex-wrap gap-2">
            <SecondaryButton onClick={exportData}>Download my data</SecondaryButton>
            <SecondaryButton onClick={exportPdf}>Download as PDF</SecondaryButton>
          </div>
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
