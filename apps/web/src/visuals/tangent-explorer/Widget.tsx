"use client";
import { useRef, useState } from "react";
import { Shell, StepList } from "../shell";
import type { WidgetProps } from "../types";
import { Btn, Row, Slider } from "../ui";
import { clampX, derivative, DERIVATIVE_TEXT, f, FN_TEXT, fmt, halve, H_MIN, sampleCurve, secantSlope, tangentSteps, viewFor, type Fn } from "./math";
import { TANGENT_FUNCTIONS } from "./schema";

export type TangentParams = { function: Fn; x: number; h: number };

const W = 320;
const H = 190;
const M = { l: 28, r: 8, t: 8, b: 18 };
const Y_FN: Record<Fn, [number, number]> = { x2: [-1, 9], x3: [-9, 9], sinx: [-1.6, 1.6], ex: [-1, 10], lnx: [-3, 2] };
const Y_DF: Record<Fn, [number, number]> = { x2: [-7, 7], x3: [-2, 32], sinx: [-1.6, 1.6], ex: [-1, 10], lnx: [-0.5, 4] };

function frame(xr: { xmin: number; xmax: number }, yr: [number, number]) {
  const X = (x: number) => M.l + ((x - xr.xmin) / (xr.xmax - xr.xmin)) * (W - M.l - M.r);
  const Y = (y: number) => H - M.b - ((y - yr[0]) / (yr[1] - yr[0])) * (H - M.t - M.b);
  return { X, Y };
}
const clampY = (y: number, yr: [number, number]) => Math.min(yr[1], Math.max(yr[0], y));
const path = (pts: { x: number; y: number }[], X: (x: number) => number, Y: (y: number) => number, yr: [number, number]) =>
  pts.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(clampY(p.y, [yr[0] - 50, yr[1] + 50])).toFixed(1)}`).join(" ");

function Axes({ xr, yr, X, Y }: { xr: { xmin: number; xmax: number }; yr: [number, number]; X: (x: number) => number; Y: (y: number) => number }) {
  const xs: number[] = [];
  for (let x = Math.ceil(xr.xmin); x <= xr.xmax; x++) xs.push(x);
  return (
    <g stroke="#999" strokeWidth="1" fontSize="9" fill="#444">
      {yr[0] <= 0 && yr[1] >= 0 ? <line x1={M.l} x2={W - M.r} y1={Y(0)} y2={Y(0)} /> : null}
      {xr.xmin <= 0 && xr.xmax >= 0 ? <line x1={X(0)} x2={X(0)} y1={M.t} y2={H - M.b} /> : null}
      <line x1={M.l} x2={M.l} y1={M.t} y2={H - M.b} stroke="#000" />
      <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke="#000" />
      {xs.map((x) => (
        <text key={x} x={X(x)} y={H - 5} textAnchor="middle" stroke="none">{x}</text>
      ))}
      <text x={M.l - 3} y={M.t + 8} textAnchor="end" stroke="none">{yr[1]}</text>
      <text x={M.l - 3} y={H - M.b} textAnchor="end" stroke="none">{yr[0]}</text>
    </g>
  );
}

export default function TangentExplorer({ params, plan, description, onInteract }: WidgetProps<TangentParams>) {
  const [fn, setFn] = useState<Fn>(params.function);
  const startH = Math.min(2, Math.max(H_MIN, params.h)); // the slider starts at 0.01
  const [x0, setX0] = useState(() => clampX(params.function, params.x));
  const [h, setH] = useState(startH);
  const [steps, setSteps] = useState(plan.steps_on);
  const dragging = useRef(false);
  const svg = useRef<SVGSVGElement>(null);

  const xr = viewFor(fn);
  const { X, Y } = frame(xr, Y_FN[fn]);
  const dfr = frame(xr, Y_DF[fn]);
  const y0 = f(fn, x0);
  const sec = secantSlope(fn, x0, h);
  const tan = derivative(fn, x0);
  const line = (slope: number) => ({ x1: X(xr.xmin), y1: Y(y0 + slope * (xr.xmin - x0)), x2: X(xr.xmax), y2: Y(y0 + slope * (xr.xmax - x0)) });
  const sLine = line(sec);
  const tLine = line(tan);
  const xMin = fn === "lnx" ? 0.3 : -3;

  const move = (x: number) => {
    const snapped = Math.round(x * 20) / 20;
    setX0(Math.min(3, Math.max(xMin, snapped)));
    onInteract("changed_param");
  };
  const fromPointer = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) * W) / r.width;
    move(xr.xmin + ((px - M.l) / (W - M.l - M.r)) * (xr.xmax - xr.xmin));
  };
  const pickFn = (next: Fn) => {
    setFn(next);
    setX0((x) => clampX(next, x));
    onInteract("changed_param");
  };

  return (
    <Shell title={`Secant to tangent for y = ${FN_TEXT[fn]}`} description={description}>
      <div role="group" aria-label="Choose a function" className="flex flex-wrap gap-2">
        {TANGENT_FUNCTIONS.map((t) => (
          <Btn key={t} pressed={fn === t} onClick={() => pickFn(t)}>{FN_TEXT[t]}</Btn>
        ))}
      </div>
      <svg
        ref={svg}
        data-testid="function-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Plot of y = ${FN_TEXT[fn]} with the secant line and the tangent line at x = ${fmt(x0)}`}
        className="mt-2 block w-full touch-none select-none"
        onPointerMove={(e) => dragging.current && fromPointer(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <Axes xr={xr} yr={Y_FN[fn]} X={X} Y={Y} />
        <path className="curve" d={path(sampleCurve(fn, "f", xr.xmin, xr.xmax, 120), X, Y, Y_FN[fn])} fill="none" stroke="#000" strokeWidth="2" />
        <line {...tLine} stroke="#666" strokeWidth="1.5" strokeDasharray="5 3" />
        <line {...sLine} stroke="#000" strokeWidth="1.5" />
        <circle cx={X(x0 + h)} cy={Y(f(fn, x0 + h))} r="4" fill="#fff" stroke="#000" strokeWidth="2" />
        <circle
          data-testid="drag-point"
          cx={X(x0)}
          cy={Y(y0)}
          r="22"
          fill="transparent"
          className="cursor-grab"
          onPointerDown={(e) => {
            dragging.current = true;
            try {
              svg.current?.setPointerCapture(e.pointerId);
            } catch {
              /* a synthetic pointer cannot be captured */
            }
          }}
        />
        <circle cx={X(x0)} cy={Y(y0)} r="5" fill="#000" pointerEvents="none" />
      </svg>
      <p className="m-0 text-xs text-muted">Solid line: secant. Dashed line: tangent. Open dot: the second point.</p>
      <svg data-testid="derivative-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Plot of the derivative ${DERIVATIVE_TEXT[fn]}, with the secant slope and the exact slope marked at x = ${fmt(x0)}`} className="mt-2 block w-full">
        <Axes xr={xr} yr={Y_DF[fn]} X={dfr.X} Y={dfr.Y} />
        <path className="curve" d={path(sampleCurve(fn, "df", xr.xmin, xr.xmax, 120), dfr.X, dfr.Y, Y_DF[fn])} fill="none" stroke="#000" strokeWidth="2" />
        <circle cx={dfr.X(x0)} cy={dfr.Y(clampY(tan, Y_DF[fn]))} r="5" fill="#000" />
        <circle data-testid="derivative-marker" data-slope={sec.toFixed(4)} cx={dfr.X(x0)} cy={dfr.Y(clampY(sec, Y_DF[fn]))} r="5" fill="#fff" stroke="#000" strokeWidth="2" />
      </svg>
      <p className="m-0 text-xs text-muted">Under the function: the derivative {DERIVATIVE_TEXT[fn]}. Filled dot: exact slope. Open dot: secant slope.</p>
      <p className="my-2 text-sm" role="status">
        Secant slope <span className="text-lg font-bold tabular-nums text-accent" data-testid="secant-slope">{fmt(sec)}</span>
        <br />
        Tangent slope f′(x) = {DERIVATIVE_TEXT[fn]}: <span className="font-semibold tabular-nums" data-testid="tangent-slope">{fmt(tan)}</span>
      </p>
      <Slider testId="x-slider" label="Point x" min={xMin} max={3} step={0.05} value={x0} onChange={move} format={(v) => v.toFixed(2)} />
      <Slider testId="h-slider" label="Step h" min={H_MIN} max={2} step={0.01} value={h} onChange={(v) => { setH(v); onInteract("changed_param"); }} format={(v) => v.toFixed(2)} />
      <Row>
        <Btn onClick={() => { setH(halve(h)); onInteract("stepped"); }}>Halve h</Btn>
        <Btn pressed={steps} onClick={() => setSteps((s) => !s)}>Show the steps</Btn>
        <Btn onClick={() => { setFn(params.function); setX0(clampX(params.function, params.x)); setH(startH); onInteract("reset"); }}>Restart</Btn>
      </Row>
      {steps ? <StepList steps={tangentSteps(fn, x0, h)} /> : null}
    </Shell>
  );
}
