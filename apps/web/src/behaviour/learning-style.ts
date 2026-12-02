// Words for "Your Learning Style": what Study Twin has noted about how a student studies, as counts and times.
// It states what was recorded and never judges the student: no labels, no verdicts, no types of learner.
import type { S } from "@/src/lib/api";

export const INTRO = "This is what Study Twin has noted about how you study, as counts. It only helps choose which quiz questions come first.";
export const QUIZ_USE = "The quiz puts questions from the pages you opened first. It never changes your score.";
export const NEVER_RECORDED = "We never record what you type or select, or where you tap on the screen.";

export type ChapterSummary = { chapterId: string; title: string; notes: string[]; quiz: string[] };
export type Pace = { pageSeconds: number | null; pages: number; answerSeconds: number | null; answers: number };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.ceil(s.length / 2) - 1];
};

/** 45 s, 1 min, 1 min 20 s, 1 h 5 min. */
export function fmtSeconds(total: number): string {
  const s = Math.max(0, Math.round(total));
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  return r > 0 ? `${m} min ${r} s` : `${m} min`;
}

/** What was recorded for one chapter, or null when nothing was. */
export function describeChapter(title: string, p: S["BehaviourProfile"]): ChapterSummary | null {
  const notes: string[] = [];
  if (p.pages_seen.length > 0) {
    notes.push(`${p.pages_seen.length} of ${p.pages_total} ${p.pages_total === 1 ? "page" : "pages"} opened`);
    if (p.notes_seconds > 0) notes.push(`${fmtSeconds(p.notes_seconds)} on the notes`);
    const sum = (k: "taps" | "rotations" | "slider_moves" | "lens_opens") => p.pages.reduce((a, x) => a + x[k], 0);
    if (sum("taps") > 0) notes.push(plural(sum("taps"), "tap", "taps"));
    if (sum("rotations") > 0) notes.push(plural(sum("rotations"), "turn of a figure", "turns of a figure"));
    if (sum("slider_moves") > 0) notes.push(plural(sum("slider_moves"), "slider move", "slider moves"));
    if (sum("lens_opens") > 0) notes.push(`explain opened ${plural(sum("lens_opens"), "time", "times")}`);
  }
  const quiz: string[] = [];
  if (p.quiz.answered > 0) {
    quiz.push(`${plural(p.quiz.answered, "answer", "answers")}, ${p.quiz.correct} right`);
    if (p.quiz.median_answer_ms !== null) quiz.push(`about ${Math.max(1, Math.round(p.quiz.median_answer_ms / 1000))} s to answer`);
    if (p.quiz.runs_finished > 0) quiz.push(`finished ${plural(p.quiz.runs_finished, "time", "times")}`);
  }
  return notes.length === 0 && quiz.length === 0 ? null : { chapterId: p.chapter_id, title, notes, quiz };
}

/** The student's usual seconds a page and seconds an answer over every chapter, with how many each rests on. */
export function usualPace(profiles: S["BehaviourProfile"][]): Pace {
  const pages = profiles.flatMap((p) => p.pages.filter((x) => x.seconds > 0).map((x) => x.seconds));
  const answers = profiles.flatMap((p) => p.questions.map((x) => x.last_answer_ms));
  return {
    pageSeconds: pages.length ? median(pages) : null,
    pages: pages.length,
    answerSeconds: answers.length ? Math.max(1, Math.round(median(answers) / 1000)) : null,
    answers: answers.length,
  };
}
