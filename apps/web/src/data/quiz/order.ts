import { TIERS, type Question } from "./types";

/**
 * Final quiz order: Normal first, then Harder, then Very hard. Inside each tier the questions with a figure are
 * spread evenly between the ones without, so a student never meets a long run of text-only questions.
 * The order inside each group follows the bank file, so the result is the same on every run.
 * tests/quiz-banks.test.ts checks that no more than 3 figure-less questions come in a row.
 */
export function withFiguresSpread(bank: Question[]): Question[] {
  const out: Question[] = [];
  for (const tier of TIERS) {
    const figured = bank.filter((q) => q.tier === tier && q.figure);
    const plain = bank.filter((q) => q.tier === tier && !q.figure);
    const n = figured.length + plain.length;
    // Figure k goes to slot floor((k + 0.5) * n / f): evenly spaced, and never at the very edge of a tier.
    const slots = new Set(figured.map((_, k) => Math.floor(((k + 0.5) * n) / figured.length)));
    let f = 0;
    let p = 0;
    for (let i = 0; i < n; i++) out.push(slots.has(i) ? figured[f++] : plain[p++]);
  }
  return out;
}
