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

/** These match the server (apps/api/behaviour/rules.py): a page with this many taps counts as lingered on, and a page
 *  read in under this share of the student's usual time counts as quickly read. */
export const TAPS_LINGERED = 5;
export const QUICK_RATIO = 0.5;

/** What the student did on each notes page, and the hints the quiz uses from it. */
type Signals = {
  fastWrong: Set<string>;
  lingered: Set<number>;
  quick: Set<number>;
  seconds: Map<number, number>;
  taps: Map<number, number>;
  lingerSeconds: number;
  prev: Map<string, S["QuestionStats"]>;
};

/**
 * Order inside a tier, with the reason for it:
 * 0 missed fast last time, 1 missed earlier, 2 on a page lingered on (long stay, explain opened, many taps),
 * 3 on a page read quickly, 4 new, 5 answered right before.
 */
function rank(q: Question, s: Signals): { rank: number; reason: string } {
  const was = s.prev.get(q.id);
  const sec = s.seconds.get(q.page) ?? 0;
  const taps = s.taps.get(q.page) ?? 0;
  if (s.fastWrong.has(q.id) && was) return { rank: 0, reason: `You answered this in ${Math.max(1, Math.round(was.last_answer_ms / 1000))} s and it was not right, so it comes up again.` };
  if (was && !was.last_correct) return { rank: 1, reason: "Not right last time, so it comes early." };
  if (s.lingered.has(q.page)) {
    const byTaps = taps >= TAPS_LINGERED && sec < s.lingerSeconds;
    if (byTaps) return { rank: 2, reason: `You tapped ${taps} times on page ${q.page}, so its questions come early.` };
    if (sec > 0) return { rank: 2, reason: `You spent ${sec} s on page ${q.page}, so its questions come early.` };
  }
  if (s.quick.has(q.page) && !was) return { rank: 3, reason: `Page ${q.page} was open for ${sec} s, so its questions come early.` };
  if (was) return { rank: 5, reason: "Right last time, so it comes later." };
  return { rank: 4, reason: sec > 0 ? `From page ${q.page}, which you opened for ${sec} s.` : `From page ${q.page}, which you opened.` };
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
  const f = flags.flags;
  const seconds = new Map(profile.pages.map((p) => [p.page, p.seconds]));
  // Quickly read pages count only when the student's reading looks quick overall, and only the pages under half their usual time.
  const usual = f.skimmed.on ? f.skimmed.facts.reference_seconds : null;
  const signals: Signals = {
    fastWrong: new Set(f.fast_and_wrong.on ? f.fast_and_wrong.items.map(String) : []),
    lingered: new Set(f.lingered.on ? f.lingered.items.map(Number) : []),
    quick: new Set(usual == null ? [] : profile.pages.filter((p) => p.seconds > 0 && p.seconds < QUICK_RATIO * usual).map((p) => p.page)),
    seconds,
    taps: new Map(profile.pages.map((p) => [p.page, p.taps])),
    lingerSeconds: f.lingered.facts.threshold_seconds ?? 60,
    prev: new Map(profile.questions.map((q) => [q.question_id, q])),
  };

  const covered = bank.filter((q) => seen.has(q.page));
  const rest = bank.filter((q) => !seen.has(q.page));
  if (covered.length === 0) return fixed; // the opened pages have no questions (a contents page, say): nothing to tailor from
  const needed = Math.max(0, Math.min(MIN_QUESTIONS, bank.length) - covered.length);
  // Up to MAX_UNSEEN questions, one per page not opened; more (and then more than one per page) only to reach MIN_QUESTIONS.
  const extra = pickUnseen(rest, seen, Math.min(rest.length, Math.max(Math.min(MAX_UNSEEN, new Set(rest.map((q) => q.page)).size), needed)));

  // Stable sort by rank (bank order breaks ties), then the figures are spread again inside each tier.
  const ranked = covered.map((q, i) => ({ q, i, ...rank(q, signals) })).sort((a, b) => a.rank - b.rank || a.i - b.i);
  const ordered = withFiguresSpread(ranked.map((x) => x.q));
  const reasons: Record<string, string> = {};
  for (const x of ranked) reasons[x.q.id] = x.reason;
  for (const q of extra) reasons[q.id] = `Page ${q.page} was not opened yet, so this one comes last.`;

  const opened = pagesText([...new Set(covered.map((q) => q.page))].sort((a, b) => a - b));
  const summary =
    extra.length > 0
      ? `Questions from ${opened}, which you opened, come first. ${extra.length} from pages not opened yet come last.`
      : `Questions from ${opened}, which you opened, come first.`;
  return { questions: [...ordered, ...extra], reasons, tailored: true, summary };
}
