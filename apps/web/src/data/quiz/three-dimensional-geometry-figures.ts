// Flat 2D line figures for the Three Dimensional Geometry quiz. Black lines on white, like a printed paper.
// Space is drawn in the book's oblique view: Y to the right, Z up, X slanting down to the left.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

type Pt = [number, number, number];
const r1 = (v: number) => Math.round(v * 10) / 10;
const text = (x: number, y: number, s: string, anchor = "middle", size = 0) =>
  `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" stroke="none"${size ? ` font-size="${size}"` : ""}>${s}</text>`;
const ital = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" stroke="none" font-style="italic">${s}</text>`;
const seg = (a: number[], b: number[], extra = "") => `<line x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}"${extra}/>`;
const dash = (a: number[], b: number[]) => seg(a, b, ` stroke-dasharray="4 3" stroke-width="1"`);
const arrow = (a: number[], b: number[], w = 1.5) => seg(a, b, ` stroke-width="${w}" marker-end="url(#ah)"`);
const dot = (p: number[], fill = "black") => `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="3.2" fill="${fill}"/>`;

/** Oblique projection with the origin at (ox, oy) and s pixels per unit. */
function view(ox: number, oy: number, s: number) {
  return (p: Pt): number[] => [ox + p[1] * s - p[0] * s * 0.55, oy - p[2] * s + p[0] * s * 0.42];
}
/** The three axes with their names, from the origin. */
function axes(P: (p: Pt) => number[], len: number, xlen = len * 0.6) {
  const O = P([0, 0, 0]), X = P([xlen, 0, 0]), Y = P([0, len, 0]), Z = P([0, 0, len]);
  return arrow(O, X, 1) + arrow(O, Y, 1) + arrow(O, Z, 1) + ital(X[0] - 4, X[1] + 15, "X") + ital(Y[0] + 10, Y[1] + 5, "Y") + ital(Z[0], Z[1] - 6, "Z") + ital(O[0] - 10, O[1] + 14, "O");
}
/** A small arc at c from direction u to direction v (screen points), with a label just outside it. */
function arc(c: number[], u: number[], v: number[], r: number, label: string) {
  const a0 = Math.atan2(u[1] - c[1], u[0] - c[0]);
  let a1 = Math.atan2(v[1] - c[1], v[0] - c[0]);
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  a1 = a0 + d;
  const p0 = [c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0)], p1 = [c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1)], m = (a0 + a1) / 2;
  return `<path d="M${r1(p0[0])} ${r1(p0[1])} A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${r1(p1[0])} ${r1(p1[1])}" fill="none" stroke-width="1"/>` + ital(c[0] + (r + 10) * Math.cos(m), c[1] + (r + 10) * Math.sin(m) + 4, label);
}

/** A line through O making the angles α, β, γ with the axes (Fig 11.1 style). */
export function directionAnglesFigure(alpha: number, beta: number, gamma: number) {
  const P = view(115, 135, 65), d: Pt = [Math.cos((alpha * Math.PI) / 180), Math.cos((beta * Math.PI) / 180), Math.cos((gamma * Math.PI) / 180)];
  const O = P([0, 0, 0]), E = P([d[0] * 1.5, d[1] * 1.5, d[2] * 1.5]);
  return (
    OPEN(260, 215, `A line L through the origin O making the angles ${alpha}, ${beta} and ${gamma} degrees with the x, y and z axes`) +
    axes(P, 1.6) +
    arrow(O, E, 2) +
    ital(E[0] + 10, E[1] - 2, "L") +
    arc(O, P([0, 1, 0]), E, 26, "β") +
    arc(O, P([0, 0, 1]), E, 40, "γ") +
    text(180, 206, `α = ${alpha}°, β = ${beta}°, γ = ${gamma}°`, "middle", 12) +
    CLOSE
  );
}

/** Two points P and Q with their coordinates and the segment PQ. */
export function twoPointsFigure(p: Pt, q: Pt) {
  const P = view(95, 172, 15), A = P(p), B = P(q);
  return (
    OPEN(260, 228, `The segment joining P(${p.join(", ")}) and Q(${q.join(", ")}) drawn in space with the axes`) +
    axes(P, 10, 5) +
    seg(A, B, ' stroke-width="2"') +
    dash(A, P([p[0], p[1], 0])) +
    dash(B, P([q[0], q[1], 0])) +
    dot(A) +
    dot(B) +
    ital(A[0] - 8, A[1] - 6, `P(${p.join(", ")})`, "end") +
    ital(B[0] + 8, B[1] - 6, `Q(${q.join(", ")})`, "start") +
    CLOSE
  );
}

/** Fig 11.3 style: position vector a of A, the given vector b, and the line through A parallel to b. */
export function lineThroughPointFigure() {
  const P = view(70, 172, 34), O = P([0, 0, 0]), A = P([1, 1, 2]), Pp = P([0, 4, 3]), b0 = P([1, 2, 3.4]), b1 = P([0.5, 3.5, 3.9]);
  const dir = [Pp[0] - A[0], Pp[1] - A[1]];
  return (
    OPEN(260, 232, "Point A with position vector a, a vector b, and the line l through A parallel to b; P is any point on l with position vector r") +
    axes(P, 4.4, 2.5) +
    seg([A[0] - dir[0] * 0.5, A[1] - dir[1] * 0.5], [Pp[0] + dir[0] * 0.35, Pp[1] + dir[1] * 0.35]) +
    arrow(O, A) +
    arrow(O, Pp) +
    arrow(b0, b1) +
    dot(A) +
    dot(Pp) +
    ital(A[0] - 4, A[1] - 9, "A") +
    ital(Pp[0] + 2, Pp[1] - 9, "P") +
    ital((O[0] + A[0]) / 2 - 9, (O[1] + A[1]) / 2, "a") +
    ital((O[0] + Pp[0]) / 2 + 6, (O[1] + Pp[1]) / 2 + 12, "r") +
    ital((b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2 - 8, "b") +
    ital(Pp[0] + dir[0] * 0.35 + 6, Pp[1] + dir[1] * 0.35, "l", "start") +
    CLOSE
  );
}

/** Fig 11.4 style: two lines through O with the angle θ between them. */
export function twoLinesFigure(label: string) {
  const P = view(90, 150, 60), O = P([0, 0, 0]), A = P([0.3, 1.8, 0.9]), B = P([-0.2, 1.1, 1.6]);
  return (
    OPEN(260, 200, label) +
    axes(P, 2, 1.3) +
    arrow(O, A, 2) +
    arrow(O, B, 2) +
    ital(A[0] + 6, A[1] + 4, "L₁", "start") +
    ital(B[0] + 6, B[1] - 2, "L₂", "start") +
    arc(O, A, B, 34, "θ") +
    CLOSE
  );
}

/** Points A, B, C on (or near) one line, with the line drawn dashed. */
export function collinearFigure(label: string) {
  const A = [50, 140], B = [130, 95], C = [210, 50];
  return (
    OPEN(260, 170, label) +
    dash([20, 157], [240, 33]) +
    seg(A, B, ' stroke-width="2"') +
    seg(B, C, ' stroke-width="2"') +
    dot(A) +
    dot(B) +
    dot(C) +
    ital(A[0] + 2, A[1] + 18, "A") +
    ital(B[0] + 4, B[1] + 18, "B") +
    ital(C[0] + 4, C[1] + 18, "C") +
    CLOSE
  );
}

/** Fig 11.5 style: a room l × w × h with the ceiling diagonal GE and the wall diagonal DB. */
export function roomFigure(l: number, w: number, h: number) {
  const s = 130 / Math.max(w + l * 0.55, h), P = view(0, 0, s);
  const p = (x: number, y: number, z: number) => P([x, y, z]);
  const O = p(0, 0, 0), A = p(l, 0, 0), B = p(l, w, 0), C = p(0, w, 0), D = p(l, 0, h), E = p(l, w, h), F = p(0, w, h), G = p(0, 0, h);
  const all = [O, A, B, C, D, E, F, G], x0 = Math.min(...all.map((q) => q[0])) - 30, y0 = Math.min(...all.map((q) => q[1])) - 22;
  const W = Math.max(...all.map((q) => q[0])) - x0 + 30, H = Math.max(...all.map((q) => q[1])) - y0 + 44;
  const edges = [[A, B], [B, C], [D, E], [E, F], [F, G], [G, D], [A, D], [B, E], [C, F]].map(([a, b]) => seg(a, b, ' stroke-width="1"')).join("");
  const hidden = [[O, A], [O, C], [O, G]].map(([a, b]) => dash(a, b)).join("");
  const name = (q: number[], t: string, dx: number, dy: number) => ital(q[0] + dx, q[1] + dy, t);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r1(x0)} ${r1(y0)} ${r1(W)} ${r1(H)}" role="img" aria-label="A room of ${l} by ${w} by ${h} units with corners O, A, B, C on the floor and G, D, E, F on the ceiling; GE crosses the ceiling and DB runs down a wall" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
    edges +
    hidden +
    seg(G, E, ' stroke-width="2.2"') +
    seg(D, B, ' stroke-width="2.2" stroke-dasharray="7 3"') +
    name(O, "O", 10, -5) +
    name(A, "A", -10, 12) +
    name(B, "B", 6, 16) +
    name(C, "C", 10, 6) +
    name(D, "D", -11, 4) +
    name(E, "E", 6, -7) +
    name(F, "F", 9, -4) +
    name(G, "G", -4, -7) +
    text(x0 + W / 2, y0 + H - 8, `${l} × ${w} × ${h}`, "middle", 12) +
    CLOSE
  );
}

/** Fig 11.6 style: two skew lines, S on l₁ and T on l₂, and the common perpendicular PQ. */
export function skewLinesFigure() {
  return (
    OPEN(260, 170, "Two skew lines l1 and l2 with a point S on l1, a point T on l2, the segment ST and the common perpendicular PQ") +
    arrow([20, 140], [245, 140]) +
    arrow([25, 60], [245, 25]) +
    seg([60, 140], [80, 50]) +
    arrow([170, 140], [170, 33]) +
    `<path d="M170 128 h12 v12" fill="none" stroke-width="1"/>` +
    dot([60, 140]) +
    dot([80, 50]) +
    dot([170, 140]) +
    dot([170, 33]) +
    ital(58, 158, "S") +
    ital(80, 42, "T") +
    ital(176, 158, "P") +
    ital(170, 22, "Q") +
    ital(250, 136, "l₁", "start") +
    ital(250, 22, "l₂", "start") +
    CLOSE
  );
}

/** Fig 11.7 style: two parallel lines, S on l₁, T on l₂, and TP perpendicular to l₁. */
export function parallelLinesFigure() {
  return (
    OPEN(260, 150, "Two parallel lines l1 and l2 with S on l1, T on l2 and the perpendicular TP from T to l1") +
    arrow([20, 120], [245, 120]) +
    arrow([20, 40], [245, 40]) +
    seg([60, 120], [170, 40]) +
    seg([170, 40], [170, 120]) +
    `<path d="M170 108 h12 v12" fill="none" stroke-width="1"/>` +
    arc([60, 120], [200, 120], [170, 40], 26, "θ") +
    dot([60, 120]) +
    dot([170, 40]) +
    dot([170, 120]) +
    ital(56, 138, "S") +
    ital(170, 30, "T") +
    ital(176, 138, "P") +
    ital(250, 116, "l₁", "start") +
    ital(250, 36, "l₂", "start") +
    CLOSE
  );
}
