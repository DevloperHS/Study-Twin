"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Btn, Row, Shell, Slider, StepList } from "../ui";
import type { WidgetProps } from "../types";
import { fmt } from "../tangent-explorer/math";
import { clampCharge, contourFromGrid, HALF, LEVELS, potentialGrid, probe, seedPoints, traceLine, type Charge } from "./math";

export type FieldParams = { charges: Charge[]; show_equipotentials?: boolean };

const sign = (q: number) => (q > 0 ? `+${q}` : `${q}`);
const GRID = 70;

export default function FieldViewer({ params, plan, description, onInteract }: WidgetProps<FieldParams>) {
  const [charges, setCharges] = useState<Charge[]>(params.charges);
  const [eq, setEq] = useState(params.show_equipotentials ?? true);
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null);
  const [steps, setSteps] = useState(plan.steps_on);
  const [size, setSize] = useState(320);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ i: number; startX: number; startY: number; moved: boolean } | null>(null);

  const lines = useMemo(() => seedPoints(charges).map((s) => ({ dir: s.dir, pts: traceLine(charges, s) })), [charges]);
  const grid = useMemo(() => (eq ? potentialGrid(charges, HALF, GRID) : null), [charges, eq]);
  const eqSegs = useMemo(() => (grid ? LEVELS.flatMap((lv) => contourFromGrid(grid, lv, HALF, GRID)) : []), [grid]);
  const reading = pt ? probe(charges, pt.x, pt.y) : null;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => setSize(el.clientWidth || 320));
    ro?.observe(el);
    setSize(el.clientWidth || 320);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(size * dpr);
    el.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (x: number) => ((x + HALF) / (2 * HALF)) * size;
    const Y = (y: number) => ((HALF - y) / (2 * HALF)) * size;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#e5e5e5";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
    // equipotentials: dashed grey
    ctx.strokeStyle = "#777";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (const [a, b] of eqSegs) {
      ctx.moveTo(X(a.x), Y(a.y));
      ctx.lineTo(X(b.x), Y(b.y));
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // field lines: solid black with an arrow in the direction of the field
    ctx.strokeStyle = "#000";
    ctx.fillStyle = "#000";
    ctx.lineWidth = 1.3;
    for (const l of lines) {
      if (l.pts.length < 2) continue;
      ctx.beginPath();
      l.pts.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
      ctx.stroke();
      const k = Math.min(l.pts.length - 2, Math.max(0, Math.floor(l.pts.length * 0.4)));
      const a = l.pts[k];
      const b = l.pts[k + 1];
      const ang = Math.atan2(-(b.y - a.y) * l.dir, (b.x - a.x) * l.dir);
      const cx = X((a.x + b.x) / 2);
      const cy = Y((a.y + b.y) / 2);
      ctx.beginPath();
      ctx.moveTo(cx + 6 * Math.cos(ang), cy + 6 * Math.sin(ang));
      ctx.lineTo(cx + 5 * Math.cos(ang + 2.5), cy + 5 * Math.sin(ang + 2.5));
      ctx.lineTo(cx + 5 * Math.cos(ang - 2.5), cy + 5 * Math.sin(ang - 2.5));
      ctx.closePath();
      ctx.fill();
    }
    // charges
    ctx.font = "bold 16px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const c of charges) {
      ctx.beginPath();
      ctx.arc(X(c.x), Y(c.y), 12, 0, 2 * Math.PI);
      ctx.fillStyle = c.q > 0 ? "#000" : "#fff";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = c.q > 0 ? "#fff" : "#000";
      ctx.fillText(c.q > 0 ? "+" : "−", X(c.x), Y(c.y) + 1);
    }
    // probe: a cross and an arrow showing only the direction of the field there
    if (pt && reading) {
      ctx.strokeStyle = "#000";
      ctx.fillStyle = "#000";
      ctx.lineWidth = 2;
      const px = X(pt.x);
      const py = Y(pt.y);
      ctx.beginPath();
      ctx.moveTo(px - 5, py);
      ctx.lineTo(px + 5, py);
      ctx.moveTo(px, py - 5);
      ctx.lineTo(px, py + 5);
      ctx.stroke();
      if (reading.magnitude > 0) {
        const ux = reading.ex / reading.magnitude;
        const uy = -reading.ey / reading.magnitude;
        const tx = px + ux * 38;
        const ty = py + uy * 38;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        const ang = Math.atan2(uy, ux);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - 9 * Math.cos(ang - 0.4), ty - 9 * Math.sin(ang - 0.4));
        ctx.lineTo(tx - 9 * Math.cos(ang + 0.4), ty - 9 * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      }
    }
  }, [charges, lines, eqSegs, pt, reading, size]);

  const toData = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 2 * HALF - HALF, y: HALF - ((e.clientY - r.top) / r.height) * 2 * HALF };
  };
  const setCharge = (i: number, patch: Partial<Charge>) => {
    setCharges((cs) => cs.map((c, k) => (k === i ? clampCharge({ ...c, ...patch }) : c)));
    onInteract("changed_param");
  };
  const keyMove = (e: React.KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (!d[e.key]) return;
    e.preventDefault();
    const step = e.shiftKey ? 1 : 0.25;
    const from = pt ?? { x: 0, y: 0 };
    setPt({ x: Math.min(HALF, Math.max(-HALF, from.x + d[e.key][0] * step)), y: Math.min(HALF, Math.max(-HALF, from.y + d[e.key][1] * step)) });
    onInteract("changed_param");
  };

  return (
    <Shell title="Electric field of point charges" description={description}>
      <canvas
        ref={canvas}
        data-testid="field-canvas"
        data-lines={lines.length}
        data-eq-segments={eqSegs.length}
        data-probe-x={pt ? pt.x.toFixed(4) : ""}
        data-probe-y={pt ? pt.y.toFixed(4) : ""}
        data-probe-mag={reading ? reading.magnitude.toFixed(4) : ""}
        role="application"
        aria-roledescription="field picture"
        aria-label="Field picture. Tap a point, or use the arrow keys, to probe the field there. Drag a charge to move it."
        tabIndex={0}
        className="block aspect-square w-full max-w-[26rem] touch-none rounded-lg border border-chip"
        onKeyDown={keyMove}
        onPointerDown={(e) => {
          const p = toData(e);
          const i = charges.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.y) < 0.7);
          drag.current = i >= 0 ? { i, startX: e.clientX, startY: e.clientY, moved: false } : null;
          if (i >= 0) {
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* a synthetic pointer cannot be captured */
            }
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) d.moved = true;
          if (!d.moved) return;
          const p = toData(e);
          setCharge(d.i, { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d) return;
          const p = toData(e);
          setPt(p);
          onInteract("changed_param");
        }}
        onPointerCancel={() => (drag.current = null)}
      />
      <p className="my-2 text-sm" role="status" data-testid="probe-readout">
        {reading ? (
          <>
            Field at ({fmt(reading.x)}, {fmt(reading.y)}): Ex = {fmt(reading.ex)}, Ey = {fmt(reading.ey)}, strength |E| ={" "}
            <span className="text-lg font-bold tabular-nums text-brand">{fmt(reading.magnitude)}</span>, direction {reading.angleDeg.toFixed(1)}° from the +x axis.
          </>
        ) : (
          "Tap the picture, or focus it and use the arrow keys, to probe the field."
        )}
      </p>
      <Row>
        <Btn pressed={eq} onClick={() => setEq((v) => !v)}>Equipotentials</Btn>
        <Btn pressed={steps} onClick={() => setSteps((v) => !v)}>Show the steps</Btn>
        <Btn disabled={!pt} onClick={() => setPt(null)}>Clear probe</Btn>
        <Btn onClick={() => { setCharges(params.charges); setPt(null); onInteract("reset"); }}>Restart</Btn>
      </Row>
      {steps && reading ? (
        <StepList
          steps={[
            ...reading.parts.map((p, i) => `Charge ${i + 1} (${sign(p.q)}) gives Ex = ${fmt(p.ex)}, Ey = ${fmt(p.ey)}.`),
            `Total: add the parts. Ex = ${fmt(reading.ex)}, Ey = ${fmt(reading.ey)}, so |E| = ${fmt(reading.magnitude)}.`,
          ]}
        />
      ) : null}
      <ul data-testid="charge-list" aria-label="Charges" className="m-0 my-2 list-none p-0 text-sm">
        {charges.map((c, i) => (
          <li key={i} className="border-t border-chip py-1">
            <span className="font-semibold">{`Charge ${i + 1}: ${sign(c.q)} at (${c.x.toFixed(1)}, ${c.y.toFixed(1)})`}</span>
            <Slider testId={`charge-${i}-x`} label={`Charge ${i + 1} x`} min={-4} max={4} step={0.1} value={c.x} onChange={(v) => setCharge(i, { x: v })} format={(v) => v.toFixed(1)} />
            <Slider testId={`charge-${i}-y`} label={`Charge ${i + 1} y`} min={-4} max={4} step={0.1} value={c.y} onChange={(v) => setCharge(i, { y: v })} format={(v) => v.toFixed(1)} />
            <Btn label={`Flip sign of charge ${i + 1}`} onClick={() => setCharge(i, { q: -c.q })}>Flip sign</Btn>
          </li>
        ))}
      </ul>
      <Row>
        <Btn disabled={charges.length >= 3} onClick={() => { setCharges((cs) => [...cs, { x: 0, y: cs.length === 2 ? -2.5 : 2.5, q: 1 }]); onInteract("changed_param"); }}>Add a charge</Btn>
        <Btn disabled={charges.length <= 1} onClick={() => { setCharges((cs) => cs.slice(0, -1)); onInteract("changed_param"); }}>Remove last charge</Btn>
      </Row>
    </Shell>
  );
}
