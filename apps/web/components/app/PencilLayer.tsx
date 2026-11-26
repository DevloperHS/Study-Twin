"use client";

import { useEffect, useRef } from "react";

export type Ink = { blockId: string; pieces: number[]; formulaBlock: boolean };

type Pt = { x: number; y: number };

/**
 * Pencil mode (front end only): the student draws a loop around words or underlines them.
 * The stroke is hit-tested against the word spans on screen; the result is handed to `onInk`.
 * Covers the screen only while the pen is on; tap stays the default way to select.
 */
export function PencilLayer({ onInk, clearKey }: { onInk: (ink: Ink | null) => void; clearKey: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pts = useRef<Pt[]>([]);

  useEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    const size = () => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
      c.getContext("2d")!.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    addEventListener("resize", size);
    return () => removeEventListener("resize", size);
  }, []);

  useEffect(() => {
    const c = canvas.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    pts.current = [];
  }, [clearKey]);

  function draw() {
    const c = canvas.current!, g = c.getContext("2d")!, p = pts.current;
    g.clearRect(0, 0, c.width, c.height);
    if (p.length < 2) return;
    g.strokeStyle = "rgba(11,104,95,0.85)";
    g.lineWidth = 3;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(p[0].x, p[0].y);
    // Smooth stroke: quadratic curves through the midpoints.
    for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2);
    g.lineTo(p[p.length - 1].x, p[p.length - 1].y);
    g.stroke();
  }

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      data-testid="pencil"
      className="fixed inset-0 z-30 h-dvh w-screen cursor-crosshair touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pts.current = [{ x: e.clientX, y: e.clientY }];
      }}
      onPointerMove={(e) => {
        if (!pts.current.length || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const last = pts.current[pts.current.length - 1];
        if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < 2) return;
        pts.current.push({ x: e.clientX, y: e.clientY });
        draw();
      }}
      onPointerUp={() => onInk(pts.current.length > 2 ? hitTest(pts.current) : null)}
      onPointerCancel={() => {
        pts.current = [];
        draw();
      }}
    />
  );
}

/** Words inside a loop, or words just above / through an underline. First block on the page only. */
export function hitTest(p: Pt[]): Ink | null {
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  const box = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  const underline = box.b - box.t < 28;
  const hit = (r: DOMRect) => {
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    if (underline) return r.right > box.l && r.left < box.r && box.t >= r.top - 4 && box.t <= r.bottom + 18;
    return cx >= box.l && cx <= box.r && cy >= box.t && cy <= box.b;
  };
  for (const block of Array.from(document.querySelectorAll<HTMLElement>("[data-block]"))) {
    const f = block.querySelector<HTMLElement>("[data-fblock]");
    if (f && hit(f.getBoundingClientRect())) return { blockId: block.dataset.block!, pieces: [], formulaBlock: true };
    const got: number[] = [];
    block.querySelectorAll<HTMLElement>("[data-piece]").forEach((el) => {
      if (Array.from(el.getClientRects()).some(hit)) got.push(Number(el.dataset.piece));
    });
    if (got.length) return { blockId: block.dataset.block!, pieces: got, formulaBlock: false };
  }
  return null;
}
