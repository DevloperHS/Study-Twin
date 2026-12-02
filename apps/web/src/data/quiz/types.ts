/** One NEET-style multiple choice question. Text may hold inline formulas in $...$ (KaTeX). */
export type Tier = "normal" | "harder" | "very-hard";

export const TIERS: Tier[] = ["normal", "harder", "very-hard"];
export const TIER_LABEL: Record<Tier, string> = { normal: "Normal", harder: "Harder", "very-hard": "Very hard" };

export type Question = {
  id: string;
  /** One idea per question. Must be unique inside a chapter bank. */
  concept: string;
  tier: Tier;
  stem: string;
  /** Inline SVG string, flat 2D, paper style. Optional. */
  figure?: string;
  /** Exactly 4 options. */
  options: [string, string, string, string];
  /** Index 0 to 3 of the right option. */
  answer: 0 | 1 | 2 | 3;
  /** Short working that shows how the answer is reached. */
  explanation: string;
  /** Only set when the match to a real NEET paper was checked, for example "NEET 2019". */
  pyq?: string;
  /** Where in the chapter notes this content is. */
  noteRef: string;
  /** Page of the chapter's notes book this question comes from (the same number `notes_activity` reports). */
  page: number;
  /** The idea that page teaches. Must equal PAGE_CONCEPTS[chapter][page] (tests/quiz-tags.test.ts). */
  conceptId: string;
};
