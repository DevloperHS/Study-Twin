// Step lists (written by people) and the scene of each process as a function of the position in the animation.
import { stepOf } from "./player";
import type { PROCESSES } from "./schema";

export type Process = (typeof PROCESSES)[number];
export type Step = { title: string; text: string };

export const SEQUENCE = "ATGCGTAC";

const DNA: Record<string, string> = { A: "T", T: "A", C: "G", G: "C" };
const RNA: Record<string, string> = { A: "U", T: "A", C: "G", G: "C" };
export const complementDna = (s: string) => [...s].map((b) => DNA[b]).join("");
/** The mRNA that pairs with a DNA template strand. */
export const complementRna = (template: string) => [...template].map((b) => RNA[b]).join("");

export const STEPS: Record<Process, Step[]> = {
  replication: [
    { title: "The DNA double helix", text: "Two strands are held together by base pairs: A with T, and C with G." },
    { title: "Helicase unwinds the strands", text: "The enzyme helicase breaks the bonds between the bases and opens the helix like a zip." },
    { title: "Primase adds primers", text: "Primase adds short RNA primers. They mark the place where copying starts." },
    { title: "DNA polymerase builds new strands", text: "DNA polymerase adds matching bases: A pairs with T, C pairs with G. The leading strand is made in one piece, the lagging strand in short fragments." },
    { title: "Ligase joins the pieces", text: "DNA ligase seals the gaps. Two identical DNA molecules result, each with one old strand and one new strand." },
  ],
  transcription: [
    { title: "A gene on the DNA", text: "A gene is a stretch of DNA. One strand, the template strand, is read." },
    { title: "RNA polymerase opens the DNA", text: "RNA polymerase binds at the promoter and opens a small bubble in the double helix." },
    { title: "mRNA is built", text: "RNA polymerase adds RNA bases that pair with the template: A with U, T with A, C with G, G with C. The mRNA grows." },
    { title: "Terminator: mRNA is released", text: "At the terminator sequence the polymerase stops and the finished mRNA leaves the DNA." },
    { title: "The DNA closes again", text: "The bubble closes and the double helix is whole again. The mRNA goes on to be translated." },
  ],
  cut_and_join: [
    { title: "Two pieces of DNA", text: "We have a plasmid (a ring of DNA) and a gene we want to put into it. Both carry the same recognition site." },
    { title: "A restriction enzyme finds its site", text: "A restriction enzyme such as EcoRI scans the DNA and stops at its recognition site, GAATTC." },
    { title: "The enzyme cuts: sticky ends", text: "The enzyme cuts each strand at a slightly different place, so each piece is left with short single-stranded overhangs called sticky ends." },
    { title: "Matching sticky ends line up", text: "Sticky ends pair by base pairing, so the gene lines up with the opened plasmid." },
    { title: "Ligase joins the backbone", text: "DNA ligase seals the sugar-phosphate backbone. The gene is now part of the plasmid: recombinant DNA." },
  ],
};

/** How far step k has got: 1 when finished, 0 when not started, between while it runs. */
export function prog(pos: number, total: number, k: number): number {
  const { c, t } = stepOf(pos, total);
  return k < c ? 1 : k === c ? t : 0;
}

const n = SEQUENCE.length;

export function replicationScene(pos: number, total: number) {
  return {
    open: Math.round(n * prog(pos, total, 1)),
    primed: prog(pos, total, 2) >= 0.5,
    added: Math.round(n * prog(pos, total, 3)),
    sealed: prog(pos, total, 4) >= 0.5,
  };
}

export function transcriptionScene(pos: number, total: number) {
  return {
    open: Math.round(n * prog(pos, total, 1) * (1 - prog(pos, total, 4))),
    rna: Math.round(n * prog(pos, total, 2)),
    released: prog(pos, total, 3) >= 0.5,
  };
}

export function cutAndJoinScene(pos: number, total: number) {
  return {
    found: prog(pos, total, 1) >= 0.5,
    cut: prog(pos, total, 2) > 0,
    open: prog(pos, total, 2),
    lower: prog(pos, total, 3),
    gap: prog(pos, total, 2) * (1 - prog(pos, total, 3)),
    joined: prog(pos, total, 4) >= 0.5,
  };
}
