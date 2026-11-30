/**
 * Pure logic for the assessment screens (diagnostic, topic test, root check): what may be sent,
 * the answer body, wording, the run summaries and where links point. The API grades everything.
 */
import type { RunKind, S } from "./api";

export type Run = S["RunOut"];
export type Question = S["QuestionOut"];
export type AnswerResult = S["AnswerOut"];
export type Confidence = S["Confidence"];

export const RUN_KINDS: RunKind[] = ["diagnostic", "topic_test", "root_check"];
export const isRunKind = (v: unknown): v is RunKind => typeof v === "string" && (RUN_KINDS as string[]).includes(v);

export const RUN_TITLE: Record<RunKind, string> = { diagnostic: "Check what you know", topic_test: "Topic test", root_check: "Check earlier topics" };

export const confidenceChoices: { value: Confidence; label: string }[] = [
  { value: "guessing", label: "Guessing" },
  { value: "fairly_sure", label: "Fairly sure" },
  { value: "certain", label: "Certain" },
];

type SubmitState = { kind: Question["kind"]; selected: string[]; none: boolean; confidence: Confidence | null; numeric?: { unit: string | null } | null; value?: string };

/** An answer can be sent once the confidence is chosen, the choice fits the question, and a number is typed when one is asked. */
export function canSubmit({ kind, selected, none, confidence, numeric, value = "" }: SubmitState): boolean {
  if (!confidence) return false;
  if (numeric && value.trim() === "") return false;
  if (kind === "mcq") return selected.length === 1;
  return selected.length > 0 || none;
}

/** Tapping an option: a single-answer question keeps one choice, a multi-answer question toggles. */
export function toggleOption(kind: Question["kind"], current: string[], id: string): string[] {
  if (kind === "mcq") return [id];
  return current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
}

type AnswerInput = { questionId: string; selected: string[]; none: boolean; confidence: Confidence; responseMs?: number; numeric?: { value: string; unit?: string } };

/** The POST …/answers body. "None of these" is an empty selection. */
export function buildAnswer(i: AnswerInput): S["AnswerIn"] {
  const body: S["AnswerIn"] = { question_id: i.questionId, selected: i.none ? [] : i.selected, confidence: i.confidence };
  if (i.responseMs !== undefined) body.response_ms = Math.max(0, Math.min(86_400_000, Math.round(i.responseMs)));
  const value = i.numeric?.value.trim();
  if (value) {
    const unit = i.numeric?.unit?.trim();
    body.numeric = unit ? { value, unit } : { value };
  }
  return body;
}

const BAND: Record<AnswerResult["band"], string> = { passed: "Passed", almost: "Almost", not_yet: "Not yet" };
export const bandLabel = (band: AnswerResult["band"]): string => BAND[band];

/** The number box starts empty; the unit box starts with the unit the question expects. */
export const initialNumeric = (q: Pick<Question, "numeric">): { value: string; unit: string } => ({ value: "", unit: q.numeric?.unit ?? "" });

export const frequencyNote = (frequency: string): string =>
  frequency === "off" ? "Quick questions are off for now. The topic test is still needed to move on." : "";

/* ---------------- summaries: `run.summary` is one of three shapes, told apart by `kind` ---------------- */

export const testSummary = (run: Run): S["TopicTestSummary"] =>
  run.summary?.kind === "topic_test" ? run.summary : { kind: "topic_test", text: "", concepts: [], carried_forward: [], next_topic_open: run.next_topic_open };

export const diagnosticSummary = (run: Run): S["DiagnosticSummary"] =>
  run.summary?.kind === "diagnostic" ? run.summary : { kind: "diagnostic", text: "", provisional: true, concepts: [], not_known: [] };

export const rootSummary = (run: Run): S["RootCheckSummary"] =>
  run.summary?.kind === "root_check" ? run.summary : { kind: "root_check", text: "", complete: false, root: null, chain: [] };

/* ---------------- links ---------------- */

export const lessonHref = (conceptId: string) => `/learn/concept/${conceptId}`;
export const topicTestHref = (conceptId: string) => `/learn/concept/${conceptId}/test`;
export const diagnosticHref = (chapterId: string) => `/learn/chapter/${chapterId}/check`;
export const rootCheckHref = (conceptId: string) => `/progress/concept/${conceptId}/root-check`;
/** Any run by id: used to carry on with a quiz after the app was closed. */
export const runHref = (kind: RunKind, runId: string) => `/learn/run/${kind}/${runId}`;

/** Where "open the next topic" goes; null at the end of the line. */
export const nextTopicLink = (s: Pick<S["TopicTestSummary"], "next_topic">): { href: string; name: string } | null =>
  s.next_topic ? { href: lessonHref(s.next_topic.concept_id), name: s.next_topic.name } : null;

/**
 * The diagnostic is started with the chapter slug and subject the questions are stored under. The chapter
 * overview only has the chapter's uuid, so the slug is read from the learner map row of one of its concepts.
 */
export function chapterScope(overview: Pick<S["ChapterOverview"], "concepts" | "subject">, map: Pick<S["MapOut"], "concepts">): { chapter_id: string; subject: string } | null {
  const ids = new Set(overview.concepts.map((c) => c.id));
  const row = map.concepts.find((c) => ids.has(c.concept_id));
  return row ? { chapter_id: row.chapter, subject: row.subject } : null;
}

/** Errors the start routes give in normal use, in plain words. */
export function startProblem(code: string): string | null {
  if (code === "no_questions_available") return "There are no questions for this yet. They appear once a person has reviewed them.";
  if (code === "not_failed_twice") return "This check opens after two wrong answers on the same topic.";
  return null;
}
