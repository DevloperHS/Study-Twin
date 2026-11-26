// Pure logic for the assessment screens: what may be submitted, the request body, wording, and where things point.
import type { components } from "@/lib/api/schema";

type S = components["schemas"];

export type Confidence = S["Confidence"];
export type RunKind = S["OpenRun"]["kind"];
export type Run = S["RunOut"];
export type Question = S["QuestionOut"];
export type AnswerResult = S["AnswerOut"];
export type OpenRun = S["OpenRun"];
export type Frequency = S["PreferencesIn"]["question_frequency"];

export const confidenceChoices: { value: Confidence; label: string }[] = [
  { value: "guessing", label: "Guessing" },
  { value: "fairly_sure", label: "Fairly sure" },
  { value: "certain", label: "Certain" },
];

type SubmitState = { kind: Question["kind"]; selected: string[]; none: boolean; confidence: Confidence | null };

/** An answer can be sent once the confidence is chosen and the selection fits the kind of question. */
export function canSubmit({ kind, selected, none, confidence }: SubmitState): boolean {
  if (!confidence) return false;
  if (kind === "mcq") return selected.length === 1;
  return selected.length > 0 || none;
}

type AnswerInput = {
  questionId: string;
  selected: string[];
  none: boolean;
  confidence: Confidence;
  responseMs?: number;
  numeric?: { value: string; unit?: string };
};

export function buildAnswer(i: AnswerInput): S["AnswerIn"] {
  const body: S["AnswerIn"] = {
    question_id: i.questionId,
    selected: i.none ? [] : i.selected,
    confidence: i.confidence,
  };
  if (i.responseMs !== undefined) body.response_ms = i.responseMs;
  const value = i.numeric?.value.trim();
  if (value) body.numeric = { value, ...(i.numeric?.unit?.trim() ? { unit: i.numeric.unit.trim() } : {}) };
  return body;
}

const BAND: Record<AnswerResult["band"], string> = { passed: "Passed", almost: "Almost", not_yet: "Not yet" };
export const bandLabel = (band: AnswerResult["band"]): string => BAND[band];

type Flagged = { numeric?: { unit: string | null } | null };

/** The question says up front when it needs a number (and the unit to expect); null when it does not. */
export function numericField(q: Flagged): { unit: string | null } | null {
  return q.numeric ?? null;
}

/** The number box starts empty; the unit box starts with the unit the question expects. */
export function initialNumeric(q: Flagged): { value: string; unit: string } {
  return { value: "", unit: numericField(q)?.unit ?? "" };
}

/** After which block (1 based count of blocks read) a quick check is offered, for the student's question setting. */
export function inlineCheckpoints(frequency: string, blockCount: number, lastTopicOfChapter: boolean): number[] {
  if (blockCount <= 0) return [];
  if (frequency === "after_few_lines") {
    const out: number[] = [];
    for (let n = 3; n <= blockCount; n += 3) out.push(n);
    return out;
  }
  if (frequency === "after_each_topic") return [blockCount];
  if (frequency === "after_section") return lastTopicOfChapter ? [blockCount] : [];
  return [];
}

export function frequencyNote(frequency: string): string {
  return frequency === "off"
    ? "Quick questions are off for now. They turn back on after this session. The topic test is still required."
    : "";
}

export const pickSessionId = (running: string | null, stored: string | null): string | null => running ?? stored ?? null;

const SCREEN: Record<RunKind, string> = { topic_test: "/test", diagnostic: "/diagnostic", root_check: "/root-cause" };
export const resumeHref = (run: Pick<OpenRun, "id" | "kind">): string => `${SCREEN[run.kind]}?run=${run.id}`;

const START: Record<RunKind, string> = {
  topic_test: "/api/v1/assessment/tests",
  diagnostic: "/api/v1/assessment/diagnostics",
  root_check: "/api/v1/assessment/root-checks",
};
export const runStartPath = (kind: RunKind): string => START[kind];

/** The kind-specific path of a run: the API keeps a route group per kind. */
export const runPath = (kind: RunKind, id: string, tail = ""): string => `${START[kind]}/${id}${tail}`;
