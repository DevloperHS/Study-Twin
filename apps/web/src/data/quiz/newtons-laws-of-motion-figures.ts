// Flat 2D line figure for the resultant of two forces. Black lines on white, like a printed paper.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

const text = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" stroke="none">${s}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, width = 1.5) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${width}" marker-end="url(#ah)"/>`;
const dashed = (x1: number, y1: number, x2: number, y2: number) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-dasharray="4 4" stroke-width="1"/>`;

export type ParallelogramOptions = {
  /** Label of the first force, drawn along the horizontal axis. */
  f1: string;
  /** Label of the second force. */
  f2: string;
  /** Angle between the forces in degrees. Drawn to scale. */
  theta: number;
  /** Relative lengths of the two arrows (any unit). */
  len1: number;
  len2: number;
  /** Label for the angle between the forces, for example "60°" or "θ". */
  angle: string;
  /** Label of the resultant, or null to leave the resultant out. */
  resultant: string | null;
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
  const s = Math.min(240 / Math.max(maxX - minX, 1e-6), 130 / Math.max(maxY, 1e-6));
  const ox = 50 - minX * s;
  const oy = 165;
  const p = (v: number[]) => [Math.round((ox + v[0] * s) * 10) / 10, Math.round((oy - v[1] * s) * 10) / 10];
  const [O, A, B, R] = [p([0, 0]), p(a), p(b), p(r)];
  const mid = (u: number[], v: number[]) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
  const ma = mid(O, A);
  const mb = mid(O, B);
  // The angle label goes in the wider of the two gaps beside the resultant, so the resultant never crosses it.
  const phi = Math.atan2(r[1], r[0]);
  const labelAt = o.resultant ? (phi > th - phi ? phi / 2 : (phi + th) / 2) : th / 2;
  const lx = O[0] + 40 * Math.cos(-labelAt);
  const ly = O[1] + 40 * Math.sin(-labelAt);
  let out = OPEN(340, 190, "Two forces acting at a point with the parallelogram completed");
  out += dashed(A[0], A[1], R[0], R[1]) + dashed(B[0], B[1], R[0], R[1]);
  out += arrow(O[0], O[1], A[0], A[1], 2.5) + text(ma[0], ma[1] + 18, o.f1);
  out += arrow(O[0], O[1], B[0], B[1], 2.5) + text(mb[0] - 12, mb[1] - 6, o.f2, "end");
  if (o.resultant) {
    out += arrow(O[0], O[1], R[0], R[1], 3) + text(R[0] + 8, R[1] - 6, o.resultant, "start");
  }
  const r0 = 22;
  if (Math.abs(o.theta - 90) < 0.01) {
    // A right angle is marked with a small square, as in textbooks.
    const q = 12;
    out += `<path d="M ${O[0] + q} ${O[1]} L ${O[0] + q} ${O[1] - q} L ${O[0]} ${O[1] - q}" fill="none" stroke-width="1"/>`;
  } else {
    const ex = O[0] + r0 * Math.cos(-th);
    const ey = O[1] + r0 * Math.sin(-th);
    out += `<path d="M ${O[0] + r0} ${O[1]} A ${r0} ${r0} 0 0 0 ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke-width="1"/>`;
  }
  out += text(lx, ly + 4, o.angle);
  return out + CLOSE;
}
