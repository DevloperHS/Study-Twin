// Maths of the field viewer. Point charges in a plane, units chosen so that k = 1 (the numbers are relative, not SI).
// Field by superposition: E = sum of q (P - C) / r³. Potential: V = sum of q / r.
export type Charge = { x: number; y: number; q: number };
export type Pt = { x: number; y: number };

export const HALF = 5; // the window is [-5, 5] on both axes
const SOFT = 0.05; // distances below this are treated as this, so nothing divides by zero

const dist = (c: Charge, x: number, y: number) => Math.max(SOFT, Math.hypot(x - c.x, y - c.y));

export function fieldAt(cs: Charge[], x: number, y: number): { ex: number; ey: number } {
  let ex = 0;
  let ey = 0;
  for (const c of cs) {
    const r = dist(c, x, y);
    ex += (c.q * (x - c.x)) / (r * r * r);
    ey += (c.q * (y - c.y)) / (r * r * r);
  }
  return { ex, ey };
}

export function potentialAt(cs: Charge[], x: number, y: number): number {
  let v = 0;
  for (const c of cs) v += c.q / dist(c, x, y);
  return v;
}

export function probe(cs: Charge[], x: number, y: number) {
  const { ex, ey } = fieldAt(cs, x, y);
  return {
    x, y, ex, ey,
    magnitude: Math.hypot(ex, ey),
    angleDeg: (Math.atan2(ey, ex) * 180) / Math.PI,
    potential: potentialAt(cs, x, y),
    parts: cs.map((c) => ({ q: c.q, ...fieldAt([c], x, y) })),
  };
}

export const clampCharge = (c: Charge): Charge => ({ x: Math.min(4, Math.max(-4, c.x)), y: Math.min(4, Math.max(-4, c.y)), q: c.q });

export type Seed = Pt & { dir: 1 | -1 };

/** Field lines start on the positive charges (8 per unit of charge). With only negative charges they are traced backwards from those. */
export function seedPoints(cs: Charge[]): Seed[] {
  const pos = cs.filter((c) => c.q > 0);
  const sources = pos.length ? pos : cs;
  const dir: 1 | -1 = pos.length ? 1 : -1;
  const out: Seed[] = [];
  for (const c of sources) {
    const n = 8 * Math.abs(c.q);
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      out.push({ x: c.x + 0.2 * Math.cos(a), y: c.y + 0.2 * Math.sin(a), dir });
    }
  }
  return out;
}

/** Follows the field direction in small fixed steps (midpoint method). Stops near a charge, outside the window, or at a null point. */
export function traceLine(cs: Charge[], start: Seed, step = 0.08, maxSteps = 500): Pt[] {
  const pts: Pt[] = [{ x: start.x, y: start.y }];
  let { x, y } = start;
  const unit = (px: number, py: number) => {
    const e = fieldAt(cs, px, py);
    const m = Math.hypot(e.ex, e.ey);
    return m < 1e-9 ? null : { dx: (start.dir * e.ex) / m, dy: (start.dir * e.ey) / m };
  };
  for (let i = 0; i < maxSteps; i++) {
    const a = unit(x, y);
    if (!a) break;
    const b = unit(x + (a.dx * step) / 2, y + (a.dy * step) / 2);
    if (!b) break;
    x += b.dx * step;
    y += b.dy * step;
    pts.push({ x, y });
    if (Math.abs(x) > HALF || Math.abs(y) > HALF) {
      pts.pop();
      break;
    }
    if (i > 2 && cs.some((c) => Math.hypot(x - c.x, y - c.y) < 0.15)) break;
  }
  return pts;
}

// Marching squares. Corner order: top-left, top-right, bottom-right, bottom-left. Edges: 0 top, 1 right, 2 bottom, 3 left.
const CASES: number[][][] = [[], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[0, 3], [1, 2]], [[0, 2]], [[0, 3]], [[0, 3]], [[0, 2]], [[0, 1], [2, 3]], [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], []];

/** Line segments of the curve V(x, y) = level, on an n x n grid over [-half, half]. */
export function contourSegments(cs: Charge[], level: number, half = HALF, n = 90): [Pt, Pt][] {
  return contourFromGrid(potentialGrid(cs, half, n), level, half, n);
}

export function potentialGrid(cs: Charge[], half = HALF, n = 90): number[][] {
  const g = (i: number) => -half + (2 * half * i) / n;
  const v: number[][] = [];
  for (let j = 0; j <= n; j++) {
    v.push([]);
    for (let i = 0; i <= n; i++) v[j].push(potentialAt(cs, g(i), g(j)));
  }
  return v;
}

/** One grid can serve every level, so a redraw while a charge is dragged computes the potential only once. */
export function contourFromGrid(v: number[][], level: number, half = HALF, n = 90): [Pt, Pt][] {
  const g = (i: number) => -half + (2 * half * i) / n;
  const out: [Pt, Pt][] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const tl = v[j][i], tr = v[j][i + 1], br = v[j + 1][i + 1], bl = v[j + 1][i];
      const idx = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
      const at = (edge: number): Pt => {
        const t = (a: number, b: number) => (b === a ? 0.5 : (level - a) / (b - a));
        if (edge === 0) return { x: g(i) + t(tl, tr) * (g(i + 1) - g(i)), y: g(j) };
        if (edge === 1) return { x: g(i + 1), y: g(j) + t(tr, br) * (g(j + 1) - g(j)) };
        if (edge === 2) return { x: g(i) + t(bl, br) * (g(i + 1) - g(i)), y: g(j + 1) };
        return { x: g(i), y: g(j) + t(tl, bl) * (g(j + 1) - g(j)) };
      };
      for (const [a, b] of CASES[idx]) out.push([at(a), at(b)]);
    }
  }
  return out;
}

export const LEVELS = [-2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2];
