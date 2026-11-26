"use client";
import { useRef, useState, type ReactNode } from "react";
import { Shell } from "../shell";
import type { WidgetProps } from "../types";
import { Btn, Row, Slider } from "../ui";
import { fmt } from "../tangent-explorer/math";
import { chainParts, chainSteps, numericCheck, slipValue, startXFor, type Inner, type Outer } from "./math";
import { INNER, OUTER } from "./schema";

export type ChainParams = { outer: Outer; inner: Inner; x?: number };

const OUTER_LABEL: Record<Outer, string> = { sin: "sin u", square: "u²", exp: "eᵘ", cube: "u³" };
const INNER_LABEL: Record<Inner, string> = { x2: "x²", two_x_plus_1: "2x + 1", x3: "x³" };

/** A part of the formula. The highlighted part is bold, underlined and on a grey ground: not colour alone. */
function Part({ on, part, children }: { on: boolean; part: string; children: ReactNode }) {
  return (
    <span data-part={part} data-on={on} className={on ? "rounded bg-neutral-200 px-1 font-bold underline decoration-2 underline-offset-4" : "px-1"}>
      {children}
    </span>
  );
}

export default function ChainRuleViewer({ params, plan, description, onInteract }: WidgetProps<ChainParams>) {
  const [outer, setOuter] = useState<Outer>(params.outer);
  const [inner, setInner] = useState<Inner>(params.inner);
  const startX = plan.start === 0 ? (params.x ?? startXFor(0)) : startXFor(plan.start);
  const [x, setX] = useState(startX);
  const [stepping, setStepping] = useState(plan.steps_on);
  const [i, setI] = useState(0);
  const finished = useRef(false);

  const p = chainParts(outer, inner);
  const steps = chainSteps(outer, inner, x);
  const cur = steps[i];
  const check = numericCheck(outer, inner, x);
  const hl = stepping ? cur.highlight : "none";

  const go = (n: number) => {
    setI(n);
    onInteract("stepped");
    if (n === steps.length - 1 && !finished.current) {
      finished.current = true;
      onInteract("finished");
    }
  };

  return (
    <Shell title="Chain rule" description={description}>
      <div role="group" aria-label="Outer function" className="flex flex-wrap items-center gap-2">
        <span className="text-sm">Outer f(u):</span>
        {OUTER.map((o) => (
          <Btn key={o} pressed={outer === o} onClick={() => { setOuter(o); onInteract("changed_param"); }}>{OUTER_LABEL[o]}</Btn>
        ))}
      </div>
      <div role="group" aria-label="Inner function" className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm">Inner g(x):</span>
        {INNER.map((n) => (
          <Btn key={n} pressed={inner === n} onClick={() => { setInner(n); onInteract("changed_param"); }}>{INNER_LABEL[n]}</Btn>
        ))}
      </div>
      <Slider testId="x-slider" label="x" min={-2} max={2} step={0.1} value={x} onChange={(v) => { setX(v); onInteract("changed_param"); }} format={(v) => v.toFixed(1)} />
      <div data-testid="chain-formula" data-highlight={hl} className="my-2 overflow-x-auto rounded-lg border border-line p-3 text-base leading-loose">
        <div>
          y = <Part on={hl === "outer" || hl === "inner"} part="y">{p.y}</Part>
        </div>
        <div>
          dy/dx = <Part on={hl === "outerDeriv" || hl === "product"} part="outerDeriv">{p.outerDeriv}</Part> ·{" "}
          <Part on={hl === "innerDeriv" || hl === "product"} part="innerDeriv">{p.innerDeriv}</Part>
        </div>
      </div>
      {plan.variant === "expose" ? (
        <p data-testid="slip" className="my-2 rounded-lg border border-black p-3 text-sm">
          A common slip: stop after the outer derivative. That gives {fmt(slipValue(outer, inner, x))} at x = {fmt(x)}, which is not the slope. The inner derivative {p.innerDeriv} is missing.
        </p>
      ) : null}
      {stepping ? (
        <div>
          <p className="m-0 font-semibold" data-testid="step-title" aria-live="polite">{`Step ${i + 1} of ${steps.length}: ${cur.title}`}</p>
          <p className="my-1 text-sm" data-testid="step-body">{cur.body}</p>
          <Row>
            <Btn disabled={i === 0} onClick={() => go(i - 1)}>Previous step</Btn>
            <Btn disabled={i === steps.length - 1} onClick={() => go(i + 1)}>Next step</Btn>
            <Btn onClick={() => { setI(0); setX(startX); finished.current = false; onInteract("reset"); }}>Restart</Btn>
            <Btn pressed onClick={() => setStepping(false)}>Show the steps</Btn>
          </Row>
        </div>
      ) : (
        <div>
          <p className="my-1 text-sm" data-testid="chain-answer" role="status">
            At x = {fmt(x)} the slope is <span className="text-lg font-bold tabular-nums text-accent">{fmt(check.exact)}</span>. Check with a number: {fmt(check.numeric)}. {check.ok ? "They agree." : "They differ."}
          </p>
          <Row>
            <Btn onClick={() => { setStepping(true); setI(0); }}>Show the steps</Btn>
          </Row>
        </div>
      )}
    </Shell>
  );
}
