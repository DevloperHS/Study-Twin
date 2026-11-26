"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MainButton } from "@/components/MainButton";
import { QueryGate } from "@/components/QueryGate";
import { Screen } from "@/components/Screen";
import { SubjectPicker } from "@/components/SubjectPicker";
import { apiFetch } from "@/lib/api";
import { signOut } from "@/lib/auth";
import { keys, usePreferences, useSubjects, type Preferences, type SubjectName } from "@/lib/queries";

type Frequency = "after_few_lines" | "after_each_topic" | "after_section" | "off";

const OPTIONS: { value: Frequency; label: string; hint: string }[] = [
  { value: "after_few_lines", label: "After a few lines", hint: "A quick question every few lines." },
  { value: "after_each_topic", label: "After each topic", hint: "Questions when you finish a topic." },
  { value: "after_section", label: "After a section", hint: "Questions after a bigger section." },
  { value: "off", label: "Off for now", hint: "Off turns back on after the session." },
];

function FrequencyForm({ p }: { p: Preferences }) {
  const qc = useQueryClient();
  // The choice shows at once (local state); the server's answer, which also carries off_until, replaces it.
  const [choice, setChoice] = useState<Frequency | null>(null);
  const save = useMutation({
    mutationKey: keys.preferences,
    mutationFn: (question_frequency: Frequency) =>
      apiFetch<Preferences>("/api/v1/preferences", { method: "PUT", body: { question_frequency } }),
    // A late answer to an older choice must not undo a newer one.
    onSuccess: (data) => {
      if (qc.isMutating({ mutationKey: keys.preferences }) <= 1) {
        qc.setQueryData(keys.preferences, data);
        setChoice(null);
      }
    },
    onError: () => {
      setChoice(null);
      void qc.invalidateQueries({ queryKey: keys.preferences });
    },
  });
  const shown = choice ?? (p.question_frequency as Frequency);
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="sr-only">Question settings</legend>
      <div className="flex flex-col gap-2">
        {OPTIONS.map((o) => (
          <label
            key={o.value}
            className={`flex min-h-14 items-start gap-3 rounded-xl border px-4 py-3 ${shown === o.value ? "border-2 border-black" : "border-line"}`}
          >
            <input
              type="radio"
              name="question_frequency"
              value={o.value}
              checked={shown === o.value}
              onChange={() => {
                setChoice(o.value);
                save.mutate(o.value);
              }}
              className="mt-1 h-6 w-6 shrink-0 accent-black"
            />
            <span>
              <span className="block font-medium">{o.label}</span>
              <span className="block text-sm text-muted">{o.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {shown === "off" ? (
        <p role="status" data-testid="off-note" className="mb-0 mt-3 text-sm">
          Questions are off. They turn back on after your session, and the topic test is still needed before the next topic
          opens.
        </p>
      ) : null}
      {save.error ? (
        <p role="alert" className="mt-3">
          {save.error.message}
        </p>
      ) : null}
    </fieldset>
  );
}

function QuestionSettings() {
  const prefs = usePreferences();
  return (
    <section aria-labelledby="q-settings" className="mb-10">
      <h2 id="q-settings" className="m-0 mb-1 text-xl font-semibold">
        When should questions appear?
      </h2>
      <QueryGate query={prefs} what="your question settings">
        {(p) => <FrequencyForm p={p} />}
      </QueryGate>
    </section>
  );
}

function SubjectSettings() {
  const qc = useQueryClient();
  const subjects = useSubjects();
  const [chosen, setChosen] = useState<SubjectName[]>([]);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (subjects.data) setChosen(subjects.data.subjects);
  }, [subjects.data]);
  const save = useMutation({
    mutationFn: (next: SubjectName[]) => apiFetch("/api/v1/subjects", { method: "PUT", body: { subjects: next } }),
    onSuccess: () => {
      setSaved(true);
      void qc.invalidateQueries({ queryKey: keys.subjects });
    },
  });
  return (
    <section aria-labelledby="subj" className="mb-10">
      <h2 id="subj" className="m-0 mb-3 text-xl font-semibold">
        Your subjects
      </h2>
      <QueryGate query={subjects} what="your subjects">
        {() => (
          <>
            <SubjectPicker
              value={chosen}
              onChange={(next) => {
                setChosen(next);
                setSaved(false);
                if (next.length > 0) save.mutate(next);
              }}
            />
            {chosen.length === 0 ? <p className="mb-0 mt-3 text-sm text-muted">Pick at least one subject.</p> : null}
            {saved ? (
              <p role="status" className="mb-0 mt-3 text-sm text-muted">
                Saved.
              </p>
            ) : null}
            {save.error ? (
              <p role="alert" className="mt-3">
                {save.error.message}
              </p>
            ) : null}
          </>
        )}
      </QueryGate>
    </section>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  return (
    <Screen title="Settings">
      <SubjectSettings />
      <QuestionSettings />
      <button
        type="button"
        className="min-h-11 bg-transparent px-0 font-medium text-muted underline underline-offset-4"
        onClick={async () => {
          await signOut();
          router.replace("/signin");
        }}
      >
        Sign out
      </button>
      <MainButton href="/">Done</MainButton>
    </Screen>
  );
}
