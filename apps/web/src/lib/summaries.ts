// `run.summary` is a union of three typed shapes told apart by `kind` (see the generated API types). These pick the one
// a screen needs, and give an empty one while a finished run has no summary yet.
import type { components } from "@/lib/api/schema";
import type { Run } from "@/lib/assess";

type S = components["schemas"];
export type TestSummary = S["TopicTestSummary"];
export type DiagnosticSummary = S["DiagnosticSummary"];
export type RootCheckSummary = S["RootCheckSummary"];

export const testSummary = (run: Run): TestSummary =>
  run.summary?.kind === "topic_test"
    ? run.summary
    : { kind: "topic_test", text: "", concepts: [], carried_forward: [], next_topic_open: run.next_topic_open };

export const diagnosticSummary = (run: Run): DiagnosticSummary =>
  run.summary?.kind === "diagnostic" ? run.summary : { kind: "diagnostic", text: "", provisional: true, concepts: [], not_known: [] };

/** Where "open the next topic" goes, from the id the API names; null at the end of the line. */
export const nextTopicLink = (s: Pick<TestSummary, "next_topic">): { href: string; name: string } | null =>
  s.next_topic ? { href: `/lesson?c=${s.next_topic.concept_id}`, name: s.next_topic.name } : null;
