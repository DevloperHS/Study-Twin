import { describe, expect, it } from "vitest";
import { complementDna, complementRna, cutAndJoinScene, replicationScene, STEPS, SEQUENCE, transcriptionScene } from "@/visuals/step-animation/steps";
import { initPlayer, nearestSpeed, reducePlayer, SPEEDS, stepOf, STEP_SECONDS, type PlayerState } from "@/visuals/step-animation/player";
import { PROCESSES } from "@/visuals/step-animation/schema";

describe("base pairing", () => {
  it("pairs A with T and C with G in DNA, and A with U in RNA", () => {
    expect(complementDna("ATGC")).toBe("TACG");
    expect(complementRna("TACGGT")).toBe("AUGCCA");
    expect(complementDna(complementDna(SEQUENCE))).toBe(SEQUENCE);
  });
});

describe("step lists", () => {
  it.each(PROCESSES)("%s has 4 to 8 steps, each with a title and an explanation", (p) => {
    expect(STEPS[p].length).toBeGreaterThanOrEqual(4);
    expect(STEPS[p].length).toBeLessThanOrEqual(8);
    for (const s of STEPS[p]) {
      expect(s.title.length).toBeGreaterThan(3);
      expect(s.text.length).toBeGreaterThan(20);
    }
  });
  it("tell the right story", () => {
    const text = (p: (typeof PROCESSES)[number]) => STEPS[p].map((s) => s.title + " " + s.text).join(" ").toLowerCase();
    expect(text("replication")).toMatch(/helicase.*polymerase.*ligase/);
    expect(text("transcription")).toMatch(/rna polymerase.*mrna.*terminat/);
    expect(text("cut_and_join")).toMatch(/restriction enzyme.*sticky ends.*ligase/);
  });
});

const N = (p: (typeof PROCESSES)[number]) => STEPS[p].length;
const grid = (n: number) => Array.from({ length: n * 20 + 1 }, (_, i) => i / 20);

describe("scenes move forward and never back", () => {
  it("replication: the helix opens, then new bases are added, then it is sealed", () => {
    const n = N("replication");
    let open = 0, added = 0;
    for (const pos of grid(n - 1)) {
      const s = replicationScene(pos, n);
      expect(s.open).toBeGreaterThanOrEqual(open);
      expect(s.added).toBeGreaterThanOrEqual(added);
      open = s.open;
      added = s.added;
    }
    const first = replicationScene(0, n);
    expect(first.open).toBe(0);
    expect(first.added).toBe(0);
    const last = replicationScene(n - 1, n);
    expect(last.open).toBe(SEQUENCE.length);
    expect(last.added).toBe(SEQUENCE.length);
    expect(last.sealed).toBe(true);
    expect(first.sealed).toBe(false);
  });
  it("transcription: a bubble opens, mRNA grows, is released, the DNA closes", () => {
    const n = N("transcription");
    let rna = 0;
    for (const pos of grid(n - 1)) {
      const s = transcriptionScene(pos, n);
      expect(s.rna).toBeGreaterThanOrEqual(rna);
      rna = s.rna;
    }
    expect(transcriptionScene(0, n).rna).toBe(0);
    expect(transcriptionScene(n - 1, n).rna).toBe(SEQUENCE.length);
    expect(transcriptionScene(n - 1, n).released).toBe(true);
    expect(transcriptionScene(n - 1, n).open).toBe(0);
  });
  it("cut and join: cut, pieces move together, then joined", () => {
    const n = N("cut_and_join");
    expect(cutAndJoinScene(0, n)).toMatchObject({ cut: false, joined: false });
    const end = cutAndJoinScene(n - 1, n);
    expect(end.joined).toBe(true);
    expect(end.gap).toBe(0);
    const mid = cutAndJoinScene(2, n);
    expect(mid.cut).toBe(true);
    expect(mid.gap).toBeGreaterThan(0);
  });
});

describe("player (play, pause, step, speed)", () => {
  const total = 5;
  const start = (reduced = false): PlayerState => initPlayer(total, { start: 0, pace: 1 }, reduced);

  it("starts paused at the first step, and a slower plan starts slower", () => {
    expect(start()).toMatchObject({ pos: 0, playing: false, speed: 1 });
    expect(initPlayer(total, { start: 2, pace: 0.5 }, false)).toMatchObject({ speed: 0.5 });
    expect(stepOf(initPlayer(total, { start: 2, pace: 1 }, false).pos, total).c).toBe(2);
    expect(nearestSpeed(0.25)).toBe(0.5);
    expect(nearestSpeed(1.4)).toBe(1.5);
    expect(SPEEDS).toEqual([0.5, 1, 1.5, 2]);
  });

  it("plays at the chosen speed, pauses, and stops at the end", () => {
    let s = reducePlayer(start(), { type: "play" }, total);
    s = reducePlayer(s, { type: "tick", seconds: STEP_SECONDS }, total);
    expect(s.pos).toBeCloseTo(1, 9);
    s = reducePlayer(s, { type: "speed", value: 2 }, total);
    s = reducePlayer(s, { type: "tick", seconds: STEP_SECONDS }, total);
    expect(s.pos).toBeCloseTo(3, 9);
    s = reducePlayer(s, { type: "pause" }, total);
    expect(reducePlayer(s, { type: "tick", seconds: 10 }, total).pos).toBeCloseTo(3, 9);
    s = reducePlayer(s, { type: "play" }, total);
    s = reducePlayer(s, { type: "tick", seconds: 60 }, total);
    expect(s.playing).toBe(false);
    expect(s.finished).toBe(true);
    expect(stepOf(s.pos, total)).toMatchObject({ c: total - 1 });
    expect(stepOf(s.pos, total).t).toBeGreaterThan(0.99);
  });

  it("Step goes to the end of the next step and stops any playing; Back goes to the one before", () => {
    let s = reducePlayer(start(), { type: "play" }, total);
    s = reducePlayer(s, { type: "next" }, total);
    expect(s.playing).toBe(false);
    expect(stepOf(s.pos, total).c).toBe(1);
    expect(stepOf(s.pos, total).t).toBeGreaterThan(0.99);
    for (let i = 0; i < 10; i++) s = reducePlayer(s, { type: "next" }, total);
    expect(stepOf(s.pos, total).c).toBe(total - 1);
    s = reducePlayer(s, { type: "prev" }, total);
    expect(stepOf(s.pos, total).c).toBe(total - 2);
    for (let i = 0; i < 10; i++) s = reducePlayer(s, { type: "prev" }, total);
    expect(s.pos).toBe(0);
  });

  it("Reduce motion: Play does nothing, Step still works", () => {
    let s = reducePlayer(start(true), { type: "play" }, total, true);
    expect(s.playing).toBe(false);
    s = reducePlayer(s, { type: "next" }, total, true);
    expect(stepOf(s.pos, total).c).toBe(1);
  });

  it("Restart returns to the start the plan gave", () => {
    let s = initPlayer(total, { start: 2, pace: 1 }, false);
    s = reducePlayer(s, { type: "next" }, total);
    s = reducePlayer(s, { type: "restart" }, total, false, 2);
    expect(stepOf(s.pos, total).c).toBe(2);
    expect(s.playing).toBe(false);
  });
});
