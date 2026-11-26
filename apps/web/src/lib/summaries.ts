// Shapes of `run.summary` (docs/specs/assessment.md section 6). The API types it as a free object, so these are narrowed here.
import type { Run } from "@/lib/assess";

export type TestSummary = {
  text: string;
  concepts: { concept_id: string; name: string; passed: boolean; state: string; carried_forward: boolean; evidence_note: string; text: string }[];
  carried_forward: { concept_id: string; name: string; text: string }[];
  next_topic_open: boolean;
};

export type DiagnosticSummary = {
  text: string;
  provisional: boolean;
  concepts: { concept_id: string; name: string; state: string; mastery: number | null; evidence_note: string }[];
  not_known: { concept_id: string; name: string; text: string }[];
};

export type RootSummary = { text: string; complete: boolean; root: unknown; chain: unknown };

export const testSummary = (run: Run): TestSummary => {
  const s = (run.summary ?? {}) as Partial<TestSummary>;
  return { text: s.text ?? "", concepts: s.concepts ?? [], carried_forward: s.carried_forward ?? [], next_topic_open: s.next_topic_open ?? run.next_topic_open };
};

export const diagnosticSummary = (run: Run): DiagnosticSummary => {
  const s = (run.summary ?? {}) as Partial<DiagnosticSummary>;
  return { text: s.text ?? "", provisional: s.provisional ?? true, concepts: s.concepts ?? [], not_known: s.not_known ?? [] };
};
