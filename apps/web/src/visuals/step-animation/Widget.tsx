"use client";
import { useEffect, useReducer, useState } from "react";
import { Shell, StepList } from "../shell";
import type { WidgetProps } from "../types";
import { Btn, Row } from "../ui";
import { initPlayer, reducePlayer, SPEEDS, stepOf } from "./player";
import { PROCESSES } from "./schema";
import { complementDna, complementRna, cutAndJoinScene, replicationScene, SEQUENCE, STEPS, transcriptionScene, type Process } from "./steps";

export type StepAnimationParams = { process: Process };

const NAME: Record<Process, string> = { replication: "Replication", transcription: "Transcription", cut_and_join: "Cutting and joining" };
const W = 320;
const H = 172;
const X = (i: number) => 24 + i * 39;

function Cell({ x, y, letter, fill = "#fff", dashed = false }: { x: number; y: number; letter: string; fill?: string; dashed?: boolean }) {
  return (
    <g>
      <rect x={x - 15} y={y} width={30} height={24} rx={4} fill={fill} stroke="#000" strokeWidth="1.5" strokeDasharray={dashed ? "3 2" : undefined} />
      <text x={x} y={y + 16} textAnchor="middle" fontSize="13" fontWeight="600" fill="#000">{letter}</text>
    </g>
  );
}
const Label = ({ x, y, children, anchor = "start" }: { x: number; y: number; children: string; anchor?: "start" | "middle" | "end" }) => (
  <text x={x} y={y} textAnchor={anchor} fontSize="11" fill="#000">{children}</text>
);

function Replication({ pos, total }: { pos: number; total: number }) {
  const s = replicationScene(pos, total);
  const comp = complementDna(SEQUENCE);
  return (
    <>
      {[...SEQUENCE].map((b, i) => {
        const open = i < s.open;
        const ty = open ? 40 : 62;
        const by = open ? 118 : 98;
        return (
          <g key={i}>
            {!open ? <line x1={X(i)} x2={X(i)} y1={ty + 24} y2={by} stroke="#888" strokeDasharray="3 2" /> : null}
            <Cell x={X(i)} y={ty} letter={b} />
            <Cell x={X(i)} y={by} letter={comp[i]} />
            {i < s.added ? <Cell x={X(i)} y={ty + 28} letter={comp[i]} fill="#ddd" /> : null}
            {i < s.added ? <Cell x={X(i)} y={by - 28} letter={b} fill="#ddd" /> : null}
          </g>
        );
      })}
      {s.primed && s.added === 0 ? (
        <>
          <Cell x={X(0)} y={68} letter="RNA" fill="#bbb" dashed />
          <Cell x={X(0)} y={90} letter="RNA" fill="#bbb" dashed />
          <Label x={X(0) + 22} y={84}>primers</Label>
        </>
      ) : null}
      {s.sealed ? (
        <>
          <line x1={X(0) - 15} x2={X(SEQUENCE.length - 1) + 15} y1={80} y2={80} stroke="#000" strokeWidth="3" />
          <line x1={X(0) - 15} x2={X(SEQUENCE.length - 1) + 15} y1={102} y2={102} stroke="#000" strokeWidth="3" />
          <Label x={W / 2} y={160} anchor="middle">Two identical DNA molecules</Label>
        </>
      ) : (
        <Label x={W / 2} y={160} anchor="middle">White: old strand. Grey: new strand.</Label>
      )}
    </>
  );
}
function Transcription({ pos, total }: { pos: number; total: number }) {
  const s = transcriptionScene(pos, total);
  const template = complementDna(SEQUENCE);
  const mrna = complementRna(template);
  return (
    <>
      {[...SEQUENCE].map((b, i) => {
        const open = i < s.open;
        const ty = open ? 46 : 70;
        const by = open ? 126 : 100;
        return (
          <g key={i}>
            {!open ? <line x1={X(i)} x2={X(i)} y1={ty + 24} y2={by} stroke="#888" strokeDasharray="3 2" /> : null}
            <Cell x={X(i)} y={ty} letter={b} />
            <Cell x={X(i)} y={by} letter={template[i]} />
            {i < s.rna ? <Cell x={X(i)} y={s.released ? 6 : 86} letter={mrna[i]} fill="#ddd" /> : null}
          </g>
        );
      })}
      {s.rna > 0 && !s.released ? <ellipse cx={X(Math.max(0, s.rna - 1))} cy={98} rx={30} ry={52} fill="none" stroke="#000" strokeDasharray="4 3" /> : null}
      <Label x={4} y={166}>{s.released ? "mRNA (grey) has left the DNA" : s.rna > 0 ? "Dashed: RNA polymerase. Grey: mRNA." : "Top: coding strand. Bottom: template strand."}</Label>
    </>
  );
}

function CutAndJoin({ pos, total }: { pos: number; total: number }) {
  const s = cutAndJoinScene(pos, total);
  const half = 35 * s.open;
  const gy = 30 + s.lower * 72;
  const bar = (x1: number, x2: number, key: string, fill = "#fff") => <rect key={key} x={x1} y={102} width={Math.max(0, x2 - x1)} height={20} rx={3} fill={fill} stroke="#000" strokeWidth="1.5" />;
  return (
    <>
      {s.joined ? (
        <>
          {bar(20, 300, "all")}
          {bar(125, 195, "gene", "#ddd")}
          <Label x={W / 2} y={150} anchor="middle">Recombinant plasmid</Label>
        </>
      ) : (
        <>
          {!s.cut ? bar(20, 300, "all") : null}
          {s.cut ? bar(20, 160 - half, "left") : null}
          {s.cut ? bar(160 + half, 300, "right") : null}
          {s.cut ? <rect x={160 - half} y={104} width={8} height={7} fill="#000" /> : null}
          {s.cut ? <rect x={160 + half - 8} y={113} width={8} height={7} fill="#000" /> : null}
          {s.found ? <line x1={160} x2={160} y1={92} y2={132} stroke="#000" strokeDasharray="4 3" /> : null}
          {s.found && !s.cut ? <Label x={160} y={146} anchor="middle">GAATTC</Label> : null}
          <rect x={125} y={gy} width={70} height={20} rx={3} fill="#ddd" stroke="#000" strokeWidth="1.5" />
          {s.cut ? <rect x={117} y={gy + 2} width={8} height={7} fill="#000" /> : null}
          {s.cut ? <rect x={195} y={gy + 11} width={8} height={7} fill="#000" /> : null}
          {s.found && !s.cut ? <line x1={125} x2={125} y1={gy - 6} y2={gy + 26} stroke="#000" strokeDasharray="4 3" /> : null}
          {s.found && !s.cut ? <line x1={195} x2={195} y1={gy - 6} y2={gy + 26} stroke="#000" strokeDasharray="4 3" /> : null}
          <Label x={4} y={20}>Gene (grey)</Label>
          <Label x={4} y={166}>Plasmid (white). Black teeth: sticky ends.</Label>
        </>
      )}
    </>
  );
}

export default function StepAnimation({ params, plan, reducedMotion, description, onInteract }: WidgetProps<StepAnimationParams>) {
  const [process, setProcess] = useState<Process>(params.process);
  const steps = STEPS[process];
  const total = steps.length;
  const startIndex = 0;
  const [s, dispatch] = useReducer(
    (st: ReturnType<typeof initPlayer>, a: Parameters<typeof reducePlayer>[1]) => reducePlayer(st, a, total, reducedMotion, startIndex),
    undefined,
    () => initPlayer(total, { start: startIndex, pace: plan.pace }, reducedMotion),
  );
  const [showSteps, setShowSteps] = useState(plan.steps_on);
  const { c } = stepOf(s.pos, total);

  useEffect(() => {
    if (!s.playing) return;
    let last = performance.now();
    let id = 0;
    const loop = (now: number) => {
      dispatch({ type: "tick", seconds: Math.min(0.25, (now - last) / 1000) });
      last = now;
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [s.playing]);

  useEffect(() => {
    if (s.finished) onInteract("finished");
  }, [s.finished, onInteract]);

  const scene =
    process === "replication" ? replicationScene(s.pos, total) : process === "transcription" ? transcriptionScene(s.pos, total) : cutAndJoinScene(s.pos, total);
  const attrs = Object.fromEntries(Object.entries(scene).filter(([k]) => ["open", "primed", "added", "sealed", "rna", "released", "found", "cut", "joined"].includes(k)).map(([k, v]) => [`data-${k}`, String(v)]));
  const title = `Step ${c + 1} of ${total}: ${steps[c].title}`;

  return (
    <Shell title={`${NAME[process]}, step by step`} description={description}>
      <div role="group" aria-label="Process" className="flex flex-wrap gap-2">
        {PROCESSES.map((p) => (
          <Btn key={p} pressed={process === p} onClick={() => { setProcess(p); dispatch({ type: "restart" }); onInteract("changed_param"); }}>{NAME[p]}</Btn>
        ))}
      </div>
      <svg
        data-testid="bio-svg"
        data-pos={s.pos.toFixed(3)}
        data-step={c}
        data-playing={String(s.playing)}
        data-finished={String(s.finished)}
        data-speed={s.speed}
        {...attrs}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${NAME[process]} drawing. ${title}.`}
        className="mt-2 block w-full rounded-lg border border-line bg-white"
      >
        {process === "replication" ? <Replication pos={s.pos} total={total} /> : process === "transcription" ? <Transcription pos={s.pos} total={total} /> : <CutAndJoin pos={s.pos} total={total} />}
      </svg>
      <p className="mb-0 mt-2 font-semibold" data-testid="step-title" aria-live="polite">{title}</p>
      <p className="mb-2 mt-0 text-sm" data-testid="step-text">{steps[c].text}</p>
      <Row>
        {reducedMotion ? null : s.playing ? <Btn onClick={() => dispatch({ type: "pause" })}>Pause</Btn> : <Btn onClick={() => dispatch({ type: "play" })}>Play</Btn>}
        <Btn disabled={c === 0 && s.pos === 0} onClick={() => { dispatch({ type: "prev" }); onInteract("stepped"); }}>Back</Btn>
        <Btn disabled={c === total - 1 && s.pos >= total - 0.01} onClick={() => { dispatch({ type: "next" }); onInteract("stepped"); }}>Step</Btn>
        <Btn onClick={() => { dispatch({ type: "restart" }); onInteract("reset"); }}>Restart</Btn>
      </Row>
      <div role="group" aria-label="Speed" className="flex flex-wrap items-center gap-2">
        {SPEEDS.map((v) => (
          <Btn key={v} label={`Speed ${v}`} pressed={s.speed === v} onClick={() => { dispatch({ type: "speed", value: v }); onInteract("changed_param"); }}>{`${v}×`}</Btn>
        ))}
        <Btn pressed={showSteps} onClick={() => setShowSteps((v) => !v)}>Show the steps</Btn>
      </div>
      {showSteps ? <StepList steps={steps.map((st) => st.title)} current={c} /> : null}
    </Shell>
  );
}
