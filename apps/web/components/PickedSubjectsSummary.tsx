"use client";

import { useSyncExternalStore } from "react";
import { PICKED_SUBJECTS_KEY, SUBJECTS } from "@/lib/subjects";

const subscribe = () => () => {};
const read = () => {
  try {
    return sessionStorage.getItem(PICKED_SUBJECTS_KEY) ?? "[]";
  } catch {
    return "[]";
  }
};

export function PickedSubjectsSummary() {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  let ids: string[] = [];
  try {
    ids = JSON.parse(raw);
  } catch {}
  const labels = SUBJECTS.filter((s) => ids.includes(s.id)).map((s) => s.label);
  return (
    <p className="font-body text-sm text-muted">
      {labels.length ? `You picked: ${labels.join(", ")}.` : "No subjects picked yet."}
    </p>
  );
}
