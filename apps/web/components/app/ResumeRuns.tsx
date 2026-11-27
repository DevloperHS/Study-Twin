"use client";
import { api } from "@/src/lib/api";
import { resumeHref } from "@/src/lib/assess";
import { useLoad } from "@/src/lib/useLoad";
import { CardLink, Section } from "./ui";

const WHAT: Record<string, string> = { topic_test: "Topic test", diagnostic: "Quick questions", root_check: "Root check" };

/** Questions started and not finished, so a closed app or a reload picks up where the student stopped. Shows nothing when there are none. */
export function ResumeRuns() {
  const open = useLoad(() => api.openRuns().catch(() => ({ runs: [] as never[] })), []);
  const runs = open.data?.runs ?? [];
  if (runs.length === 0) return null;
  return (
    <Section title="Carry on">
      {runs.map((r) => (
        <CardLink key={r.id} href={resumeHref(r)} title={WHAT[r.kind] ?? "Questions"} sub="Pick up where you stopped" />
      ))}
    </Section>
  );
}
