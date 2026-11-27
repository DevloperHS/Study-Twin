import { describe, expect, it } from "vitest";
import { clampCharge, contourSegments, fieldAt, potentialAt, probe, seedPoints, traceLine, type Charge } from "@/src/visuals/field-viewer/math";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const dipole: Charge[] = [{ x: -1, y: 0, q: 1 }, { x: 1, y: 0, q: -1 }];

describe("field maths", () => {
  it("a single charge follows E = q / r² pointing away from a positive charge", () => {
    const e = fieldAt([{ x: 0, y: 0, q: 2 }], 3, 0);
    expect(e.ex).toBeCloseTo(2 / 9, 12);
    expect(e.ey).toBeCloseTo(0, 12);
    const f = fieldAt([{ x: 0, y: 0, q: 2 }], 0, -2);
    expect(f.ex).toBeCloseTo(0, 12);
    expect(f.ey).toBeCloseTo(-0.5, 12);
    const neg = fieldAt([{ x: 0, y: 0, q: -1 }], 2, 0);
    expect(neg.ex).toBeCloseTo(-0.25, 12);
  });

  it("superposition: the field of many charges is the sum of the fields of each one", () => {
    const r = rng(3);
    for (let n = 0; n < 100; n++) {
      const cs: Charge[] = Array.from({ length: 3 }, () => ({ x: r() * 8 - 4, y: r() * 8 - 4, q: [-2, -1, 1, 2][Math.floor(r() * 4)] }));
      const x = r() * 10 - 5;
      const y = r() * 10 - 5;
      const total = fieldAt(cs, x, y);
      const sum = cs.reduce((a, c) => ({ ex: a.ex + fieldAt([c], x, y).ex, ey: a.ey + fieldAt([c], x, y).ey }), { ex: 0, ey: 0 });
      expect(total.ex).toBeCloseTo(sum.ex, 10);
      expect(total.ey).toBeCloseTo(sum.ey, 10);
      expect(potentialAt(cs, x, y)).toBeCloseTo(cs.reduce((a, c) => a + potentialAt([c], x, y), 0), 10);
    }
  });

  it("dipole: the field at the midpoint is 2 along +x; two equal charges cancel at the midpoint", () => {
    const e = fieldAt(dipole, 0, 0);
    expect(e.ex).toBeCloseTo(2, 12);
    expect(e.ey).toBeCloseTo(0, 12);
    const same = fieldAt([{ x: -1, y: 0, q: 1 }, { x: 1, y: 0, q: 1 }], 0, 0);
    expect(Math.hypot(same.ex, same.ey)).toBeLessThan(1e-12);
  });

  it("E equals minus the gradient of the potential (numeric differentiation)", () => {
    const r = rng(9);
    const cs: Charge[] = [{ x: -1.2, y: 0.3, q: 2 }, { x: 1.5, y: -0.7, q: -1 }, { x: 0.2, y: 2, q: 1 }];
    for (let n = 0; n < 50; n++) {
      const x = r() * 8 - 4;
      const y = r() * 8 - 4;
      if (cs.some((c) => Math.hypot(c.x - x, c.y - y) < 0.6)) continue;
      const h = 1e-5;
      const gx = (potentialAt(cs, x + h, y) - potentialAt(cs, x - h, y)) / (2 * h);
      const gy = (potentialAt(cs, x, y + h) - potentialAt(cs, x, y - h)) / (2 * h);
      const e = fieldAt(cs, x, y);
      expect(e.ex).toBeCloseTo(-gx, 5);
      expect(e.ey).toBeCloseTo(-gy, 5);
    }
  });

  it("does not blow up on top of a charge", () => {
    const e = fieldAt([{ x: 0, y: 0, q: 1 }], 0, 0);
    expect(Number.isFinite(e.ex) && Number.isFinite(e.ey)).toBe(true);
    expect(Number.isFinite(potentialAt([{ x: 0, y: 0, q: 1 }], 0, 0))).toBe(true);
  });

  it("probe reports the vector, its size and the part from each charge", () => {
    const p = probe(dipole, 0, 0);
    expect(p.ex).toBeCloseTo(2, 12);
    expect(p.magnitude).toBeCloseTo(2, 12);
    expect(p.angleDeg).toBeCloseTo(0, 9);
    expect(p.parts).toHaveLength(2);
    expect(p.parts[0].ex + p.parts[1].ex).toBeCloseTo(p.ex, 12);
  });

  it("seeds more lines for a bigger charge, all on a small circle around it", () => {
    const one = seedPoints([{ x: 0, y: 0, q: 1 }]);
    const two = seedPoints([{ x: 0, y: 0, q: 2 }]);
    expect(two.length).toBe(one.length * 2);
    for (const s of two) expect(Math.hypot(s.x, s.y)).toBeCloseTo(0.2, 9);
  });

  it("a field line leaves a positive charge and ends on the negative one, and stays inside the window", () => {
    const line = traceLine(dipole, { x: -0.8, y: 0, dir: 1 });
    const end = line[line.length - 1];
    expect(Math.hypot(end.x - 1, end.y)).toBeLessThan(0.3);
    expect(line.every((p) => Math.abs(p.x) <= 5.01 && Math.abs(p.y) <= 5.01)).toBe(true);
    expect(line.length).toBeGreaterThan(10);
  });

  it("an equipotential of one charge is a circle of radius q / V", () => {
    const segs = contourSegments([{ x: 0, y: 0, q: 1 }], 0.5, 5, 100);
    expect(segs.length).toBeGreaterThan(40);
    for (const s of segs) for (const p of [s[0], s[1]]) expect(Math.hypot(p.x, p.y)).toBeCloseTo(2, 1);
  });

  it("keeps a moved charge inside the window", () => {
    expect(clampCharge({ x: 9, y: -9, q: 1 })).toEqual({ x: 4, y: -4, q: 1 });
  });

  it("the same input always gives the same drawing", () => {
    expect(traceLine(dipole, { x: -0.8, y: 0.1, dir: 1 })).toEqual(traceLine(dipole, { x: -0.8, y: 0.1, dir: 1 }));
  });
});
