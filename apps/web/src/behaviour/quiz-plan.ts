// Chooses and orders the chapter quiz from what the student did (notes pages opened, earlier answers).
// Pure: the same bank, profile and flags always give the same plan. It never changes a score or a mastery value.
// Tailoring only selects and orders questions of the fixed bank; every reason states numbers, never a verdict.
import { withFiguresSpread } from "@/src/data/quiz/order";
import type { Question } from "@/src/data/quiz/types";
import type { S } from "@/src/lib/api";

/** The quiz serves at least this many questions when the bank has them. */
export const MIN_QUESTIONS = 10;
/** At most this many questions from pages the student has not opened, each from a different page, always last. */
export const MAX_UNSEEN = 3;

export type QuizPlan = {
  questions: Question[];
  /** Why each question is here, by question id. Empty when the fixed order is used. */
  reasons: Record<string, string>;
  tailored: boolean;
  /** One line for the first question, in numbers. Empty when the fixed order is used. */
  summary: string;
};

const pagesText = (pages: number[]) => (pages.length === 1 ? `page ${pages[0]}` : `pages ${pages.slice(0, -1).join(", ")} and ${pages[pages.length - 1]}`);

/** Order inside a tier: missed fast last time, missed earlier, on a page lingered on, new, answered right before. */
function priority(q: Question, fastWrong: Set<string>, lingered: Set<number>, prev: Map<string, S["QuestionStats"]>): number {
  if (fastWrong.has(q.id)) return 0;
  const p = prev.get(q.id);
  if (p && !p.last_correct) return 1;
  if (lingered.has(q.page)) return 2;
  if (p && p.last_correct) return 4;
  return 3;
}

/** Pages the student has not opened, nearest to an opened page first. One question per page per round, in bank order. */
function pickUnseen(rest: Question[], seen: Set<number>, count: number): Question[] {
  const nearest = (page: number) => Math.min(...[...seen].map((s) => Math.abs(s - page)));
  const pages = [...new Set(rest.map((q) => q.page))].sort((a, b) => nearest(a) - nearest(b) || a - b);
  const byPage = new Map(pages.map((p) => [p, rest.filter((q) => q.page === p)]));
  const out: Question[] = [];
  for (let round = 0; out.length < count && round < rest.length; round++)
    for (const p of pages) {
      const q = byPage.get(p)![round];
      if (q && out.length < count) out.push(q);
    }
  return out;
}

export function planQuiz(bank: Question[], profile: S["BehaviourProfile"] | null, flags: S["FlagsOut"] | null): QuizPlan {
  const fixed: QuizPlan = { questions: bank, reasons: {}, tailored: false, summary: "" };
  if (!profile || !flags || bank.length === 0 || profile.pages_seen.length === 0) return fixed;

  const seen = new Set(profile.pages_seen);
  const seconds = new Map(profile.pages.map((p) => [p.page, p.seconds]));
  const prev = new Map(profile.questions.map((q) => [q.question_id, q]));
  const f = flags.flags;
  const fastWrong = new Set(f.fast_and_wrong.on ? f.fast_and_wrong.items.map(String) : []);
  const lingered = new Set(f.lingered.on ? f.lingered.items.map(Number) : []);

  const covered = bank.filter((q) => seen.has(q.page));
  const rest = bank.filter((q) => !seen.has(q.page));
  if (covered.length === 0) return fixed; // the opened pages have no questions (a contents page, say): nothing to tailor from
  const needed = Math.max(0, Math.min(MIN_QUESTIONS, bank.length) - covered.length);
  // Up to MAX_UNSEEN questions, one per page not opened; more (and then more than one per page) only to reach MIN_QUESTIONS.
  const extra = pickUnseen(rest, seen, Math.min(rest.length, Math.max(Math.min(MAX_UNSEEN, new Set(rest.map((q) => q.page)).size), needed)));

  // Stable sort by priority (bank order breaks ties), then the figures are spread again inside each tier.
  const ordered = withFiguresSpread(
    covered
      .map((q, i) => ({ q, i, p: priority(q, fastWrong, lingered, prev) }))
      .sort((a, b) => a.p - b.p || a.i - b.i)
      .map((x) => x.q),
  );

  const reasons: Record<string, string> = {};
  for (const q of ordered) {
    const was = prev.get(q.id);
    const sec = seconds.get(q.page) ?? 0;
    if (fastWrong.has(q.id) && was) reasons[q.id] = `You answered this in ${Math.max(1, Math.round(was.last_answer_ms / 1000))} s and it was not right, so it comes up again.`;
    else if (was && !was.last_correct) reasons[q.id] = "Not right last time, so it comes early.";
    else if (lingered.has(q.page) && sec > 0) reasons[q.id] = `You spent ${sec} s on page ${q.page}, so its questions come early.`;
    else if (was) reasons[q.id] = "Right last time, so it comes later.";
    else reasons[q.id] = sec > 0 ? `From page ${q.page}, which you opened for ${sec} s.` : `From page ${q.page}, which you opened.`;
  }
  for (const q of extra) reasons[q.id] = `Page ${q.page} was not opened yet, so this one comes last.`;

  const opened = pagesText([...new Set(covered.map((q) => q.page))].sort((a, b) => a - b));
  const summary =
    extra.length > 0
      ? `Questions from ${opened}, which you opened, come first. ${extra.length} from pages not opened yet come last.`
      : `Questions from ${opened}, which you opened, come first.`;
  return { questions: [...ordered, ...extra], reasons, tailored: true, summary };
}
