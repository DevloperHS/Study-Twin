// Flat 2D line figures for the resultant of two forces. Black lines on white, like a printed paper.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

const r1 = (v: number) => Math.round(v * 10) / 10;
const text = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" stroke="none">${s}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, width = 1.5) =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke-width="${width}" marker-end="url(#ah)"/>`;
const line = (x1: number, y1: number, x2: number, y2: number, extra = "") =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"${extra}/>`;
const dashed = (x1: number, y1: number, x2: number, y2: number) => line(x1, y1, x2, y2, ` stroke-dasharray="4 4" stroke-width="1"`);
const dot = (x: number, y: number) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="3"/>`;

/** An angle mark at O from direction a to direction b (radians, counter-clockwise on paper). A square for 90°. */
function angleMark(O: number[], a: number, b: number, radius: number): string {
  if (Math.abs(Math.abs(b - a) - Math.PI / 2) < 1e-6) {
    const q = 12;
    const u = [Math.cos(a), -Math.sin(a)];
    const v = [Math.cos(b), -Math.sin(b)];
    const P = (s: number, t: number) => `${r1(O[0] + q * (s * u[0] + t * v[0]))} ${r1(O[1] + q * (s * u[1] + t * v[1]))}`;
    return `<path d="M ${P(1, 0)} L ${P(1, 1)} L ${P(0, 1)}" fill="none" stroke-width="1"/>`;
  }
  const s = [O[0] + radius * Math.cos(a), O[1] - radius * Math.sin(a)];
  const e = [O[0] + radius * Math.cos(b), O[1] - radius * Math.sin(b)];
  return `<path d="M ${r1(s[0])} ${r1(s[1])} A ${radius} ${radius} 0 0 0 ${r1(e[0])} ${r1(e[1])}" fill="none" stroke-width="1"/>`;
}

export type ParallelogramOptions = {
  /** Label of the first force, drawn along the horizontal axis. */
  f1: string;
  /** Label of the second force. */
  f2: string;
  /** Angle between the forces in degrees. Drawn to scale. */
  theta: number;
  /** Relative lengths of the two arrows (any unit). Drawn to scale. */
  len1: number;
  len2: number;
  /** Label for the angle between the forces, for example "60°" or "θ". Empty for no label. */
  angle: string;
  /** Label of the resultant, or null to leave the resultant out. */
  resultant: string | null;
  /** Label of the angle between the resultant and the first force, for example "30°". Optional. */
  phi?: string;
  /** Draw x and y axes through the common point. */
  axes?: boolean;
};

/** Two forces from one point, the dashed parallelogram and (optionally) the resultant diagonal. */
export function parallelogramFigure(o: ParallelogramOptions): string {
  const th = (o.theta * Math.PI) / 180;
  const a = [o.len1, 0];
  const b = [o.len2 * Math.cos(th), o.len2 * Math.sin(th)];
  const r = [a[0] + b[0], a[1] + b[1]];
  const xs = [0, a[0], b[0], r[0]];
  const ys = [0, a[1], b[1], r[1]];
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const W = 340;
  const s = Math.min(230 / Math.max(maxX - minX, 1e-6), 135 / Math.max(maxY, 1e-6));
  // Centre the drawing across the width; the common point sits low so the labels above it have room.
  const ox = (W - (maxX - minX) * s) / 2 - minX * s;
  const oy = 170;
  const p = (v: number[]) => [ox + v[0] * s, oy - v[1] * s];
  const [O, A, B, R] = [p([0, 0]), p(a), p(b), p(r)];
  const mid = (u: number[], v: number[]) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
  const ma = mid(O, A);
  const mb = mid(O, B);
  const phi = Math.atan2(r[1], r[0]);
  let out = OPEN(W, 200, "Two forces acting at a point with the parallelogram completed");
  if (o.axes) {
    out += arrow(O[0] - 20, O[1], W - 12, O[1], 1) + text(W - 12, O[1] + 18, "x", "end");
    out += arrow(O[0], O[1] + 20, O[0], 14, 1) + text(O[0] - 8, 22, "y", "end");
  }
  out += dashed(A[0], A[1], R[0], R[1]) + dashed(B[0], B[1], R[0], R[1]);
  out += arrow(O[0], O[1], A[0], A[1], 2.5) + text(ma[0], ma[1] + 20, o.f1);
  // The label of the second force sits on its outer side, away from the parallelogram.
  // With axes drawn, the outer side is taken by the y-axis, so the label goes on the inner side.
  const side = o.axes ? -1 : 1;
  const nb = [-Math.sin(th) * side, -Math.cos(th) * side];
  out += arrow(O[0], O[1], B[0], B[1], 2.5) + text(mb[0] + 16 * nb[0] - 4 * side, mb[1] + 16 * nb[1] + 4, o.f2, o.axes ? "start" : "end");
  if (o.resultant) out += arrow(O[0], O[1], R[0], R[1], 3) + text(R[0] + 8, R[1] - 6, o.resultant, "start");
  // Angle between the forces: arc near O. Its label goes in the wider of the two gaps beside the resultant.
  out += angleMark(O, 0, th, 26);
  if (o.angle) {
    // Without a resultant the label sits in the middle of the arc. With one, it goes in a gap beside R: the gap
    // between R and F2 when the angle of R from F1 is also marked, else the wider gap. It sits far enough out
    // that it (about 30 px wide) fits between the two lines.
    const beyondR = o.phi !== undefined || th - phi >= phi;
    const gap = !o.resultant ? th : beyondR ? th - phi : phi;
    const at = !o.resultant ? th / 2 : beyondR ? (phi + th) / 2 : phi / 2;
    const lr = !o.resultant ? 40 : Math.min(70, Math.max(44, 17 / Math.sin(gap / 2)));
    out += text(O[0] + lr * Math.cos(at), O[1] - lr * Math.sin(at) + 5, o.angle);
  }
  if (o.phi !== undefined && o.resultant) {
    out += angleMark(O, 0, phi, 62);
    if (o.phi) out += text(O[0] + 78 * Math.cos(phi / 2), O[1] - 78 * Math.sin(phi / 2) + 5, o.phi);
  }
  return out + CLOSE;
}

/** Two forces along one line, from the point O. Each force is drawn to scale with its label. */
export function collinearFigure(right: { label: string; size: number }, left: { label: string; size: number }): string {
  const s = 120 / Math.max(right.size, left.size);
  const O = [170, 60];
  return (
    OPEN(340, 110, "Two forces acting along one line in opposite directions from a point O") +
    dashed(20, O[1], 320, O[1]) +
    arrow(O[0], O[1], O[0] + right.size * s, O[1], 2.5) +
    text(O[0] + (right.size * s) / 2, O[1] - 12, right.label) +
    arrow(O[0], O[1], O[0] - left.size * s, O[1], 2.5) +
    text(O[0] - (left.size * s) / 2, O[1] - 12, left.label) +
    dot(O[0], O[1]) +
    text(O[0], O[1] + 22, "O") +
    text(O[0] + 150, O[1] + 40, "east →", "end") +
    text(O[0] - 150, O[1] + 40, "← west", "start") +
    CLOSE
  );
}

/** Two forces drawn on a square grid from the point O. Ends are given in grid squares (x right, y up). */
export function gridForcesFigure(f1: [number, number], f2: [number, number], scale: string): string {
  const q = 34;
  const cols = [-2, 5];
  const rows = [0, 4];
  const X = (c: number) => 30 + (c - cols[0]) * q;
  const Y = (r: number) => 170 - r * q;
  let out = OPEN(300, 210, `Two forces from a point O drawn on a square grid, ${scale}`);
  for (let c = cols[0]; c <= cols[1]; c++) out += line(X(c), Y(rows[0]), X(c), Y(rows[1]), ` stroke="#999" stroke-width="0.75"`);
  for (let r = rows[0]; r <= rows[1]; r++) out += line(X(cols[0]), Y(r), X(cols[1]), Y(r), ` stroke="#999" stroke-width="0.75"`);
  const O = [X(0), Y(0)];
  out += arrow(O[0], O[1], X(f1[0]), Y(f1[1]), 2.5) + text((O[0] + X(f1[0])) / 2, O[1] + 18, "F₁");
  out += arrow(O[0], O[1], X(f2[0]), Y(f2[1]), 2.5) + text(X(f2[0]) - 10, Y(f2[1]) + 22, "F₂", "end");
  out += dot(O[0], O[1]) + text(O[0] - 6, O[1] + 18, "O", "end");
  out += text(150, 204, scale);
  return out + CLOSE;
}

/** Graph of the resultant R of two fixed forces against the angle θ between them, drawn from Eq. (1). */
export function resultantGraphFigure(f1: number, f2: number): string {
  const x0 = 60;
  const y0 = 170;
  const w = 240;
  const top = Math.ceil((f1 + f2) / 5) * 5 + 3;
  const X = (deg: number) => x0 + (deg / 180) * w;
  const Y = (R: number) => y0 - (R / top) * 140;
  const R = (deg: number) => Math.sqrt(f1 * f1 + f2 * f2 + 2 * f1 * f2 * Math.cos((deg * Math.PI) / 180));
  const pts = Array.from({ length: 37 }, (_, i) => `${r1(X(i * 5))},${r1(Y(R(i * 5)))}`).join(" ");
  const max = f1 + f2;
  const min = Math.abs(f1 - f2);
  let out = OPEN(340, 210, `Graph of the resultant R against the angle theta: R is ${max} N at 0 degrees and ${min} N at 180 degrees`);
  out += arrow(x0, y0, x0 + w + 20, y0, 1) + arrow(x0, y0, x0, 14, 1);
  out += text(x0 - 8, 22, "R (N)", "end") + text(x0 + w + 22, y0 - 8, "θ", "end");
  out += `<polyline points="${pts}" fill="none" stroke-width="2.5"/>`;
  out += dot(X(0), Y(max)) + dot(X(180), Y(min));
  out += dashed(x0, Y(min), X(180), Y(min)) + dashed(X(180), Y(min), X(180), y0) + dashed(X(90), y0, X(90), y0 - 6);
  out += text(x0 - 8, Y(max) + 5, String(max), "end") + text(x0 - 8, Y(min) + 5, String(min), "end");
  out += text(x0, y0 + 18, "0°") + text(X(90), y0 + 18, "90°") + text(X(180), y0 + 18, "180°");
  return out + CLOSE;
}
