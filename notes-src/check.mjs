// Numeric cross-check of every formula and figure direction used by the notes.
//   node notes-src/check.mjs
// Loads each notes-src/<book>/model.js (the same code the figures call) and compares it with the
// textbook numbers printed on the pages and with the vector directions drawn in the figures.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const load = (book, name) => { const ctx = {}; vm.runInNewContext(readFileSync(join(here, book, "model.js"), "utf8"), ctx); return ctx[name]; };
let fails = 0, n = 0;
function near(label, got, want, rel = 0.005) {
  n++; const ok = Math.abs(got - want) <= Math.abs(want) * rel + 1e-12;
  if (!ok) fails++; console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${got.toPrecision(5)} (want ${want})`);
}
function truth(label, cond) { n++; if (!cond) fails++; console.log(`${cond ? "ok  " : "FAIL"} ${label}`); }
const deg = Math.PI / 180;

/* ---------------- Magnetism and Matter ---------------- */
const M = load("magnetism", "MAG");
{ // Fig 5.3(a) values (Exercise 5.3) and the claims in the "Check" note
  const N = 800, I = 3, A = 2.5e-4, a = Math.sqrt(A / Math.PI), l = 0.04, m = N * I * A;
  near("m = NIA (Ex 5.3)", m, 0.6);
  near("exact/dipole at r = 6 cm (note: 21 % larger)", M.solenoidAxial(0.06, N, I, l, a) / M.dipoleAxial(m, 0.06), 1.21, 0.01);
  near("exact/dipole at r = 9 cm (note: 9 % larger)", M.solenoidAxial(0.09, N, I, l, a) / M.dipoleAxial(m, 0.09), 1.09, 0.01);
  truth("exact/dipole falls towards 1 as r grows", M.solenoidAxial(0.11, N, I, l, a) / M.dipoleAxial(m, 0.11) < M.solenoidAxial(0.09, N, I, l, a) / M.dipoleAxial(m, 0.09));
}
{ // Eqs (5.2), (5.3) and the torque arrow direction in Fig 5.3(b)
  near("τ at 90° = mB (m=1.5, B=0.22)", M.torque(1.5, 0.22, 90 * deg), 0.33);
  near("U at 0° = −mB", M.energy(1.5, 0.22, 0), -0.33);
  near("U at 180° = +mB", M.energy(1.5, 0.22, Math.PI), 0.33);
  // m = (cos θ, 0, −sin θ), B = +x  →  m × B = (0, mz·B, 0) computed independently
  for (const t of [30, 120, -60]) { const th = t * deg, mz = -Math.sin(th); truth(`torque arrow sign at θ=${t}° matches m×B`, Math.sign(M.torqueY(1, 1, th)) === Math.sign(mz)); }
}
{ // Eqs (5.4), (5.5) and the general dipole field used in Figs 5.4 and Ex 5.7
  near("Ex 5.7(a) B_A = 9.6e-5 T", M.dipoleAxial(0.48, 0.1), 9.6e-5);
  near("Ex 5.7(b) B_E = 4.8e-5 T", M.dipoleEquatorial(0.48, 0.1), 4.8e-5);
  near("axial = 2 × equatorial", M.dipoleAxial(1, 0.3) / M.dipoleEquatorial(1, 0.3), 2);
  const d0 = M.dipoleDir(0), d90 = M.dipoleDir(90 * deg);
  truth("α = 0°: B along +m", d0[0] > 0 && Math.abs(d0[1]) < 1e-12);
  truth("α = 90°: B opposite to m", d90[0] < 0 && Math.abs(d90[1]) < 1e-12);
  near("|B(α)| from the direction vector = √(1+3cos²α) (α=45°)", Math.hypot(...M.dipoleDir(45 * deg)), Math.sqrt(1 + 3 * 0.5));
  near("dipoleMag at α=0 equals axial formula", M.dipoleMag(0.48, 0.1, 0), M.dipoleAxial(0.48, 0.1));
  near("doubling r divides B by 8", M.dipoleMag(1, 0.1, 0.3) / M.dipoleMag(1, 0.2, 0.3), 8);
}
{ // Example 5.2 verdicts (Fig 5.4): P has m along −z; rc = 3
  const rc = 3, Q = { Q1: [[-1, 0], [1, 0]], Q2: [[1, 0], [1, 0]], Q3: [[rc, 0], [0, 1]], Q4: [[0, -rc], [0, 1]], Q5: [[-rc, 0], [0, -1]], Q6: [[0, rc], [0, -1]] };
  const want = { Q1: "x", Q2: "x", Q3: "s", Q4: "u", Q5: "u", Q6: "s" }, U = {};
  for (const k in Q) { const r = M.verdict(Q[k][0], Q[k][1], rc); U[k] = r.U; truth(`Ex 5.2 ${k}: ${r.v} (want ${want[k]})`, r.v === want[k]); }
  truth("Ex 5.2(c): lowest energy is PQ6", Object.keys(U).filter((k) => want[k] !== "x").every((k) => U.Q6 <= U[k]));
  near("Q6 energy is twice Q3's (axis field = 2 × equatorial)", U.Q6 / U.Q3, 2);
}
{ // Example 5.5 and Eqs (5.8)–(5.15)
  const c = M.core(1000, 2, 400);
  near("Ex 5.5(a) H = 2×10³ A/m", c.H, 2000); near("Ex 5.5(b) M = 7.98×10⁵ A/m", c.M, 7.98e5);
  near("Ex 5.5(c) B ≈ 1.005 T", c.B, 1.0053, 0.001); near("Ex 5.5(d) I_M = 798 A", c.IM, 798);
  near("sphere B_in/B0 at μr = 1.5", M.sphereInside(1.5), 3 * 1.5 / 3.5);
  near("superconductor sphere: B_in = 0", M.sphereInside(0) + 1, 1);
}
{ // Exercises 5.1–5.6
  near("5.1 m = τ/(B sin30°)", 4.5e-2 / (0.25 * Math.sin(30 * deg)), 0.36);
  near("5.2 U stable = −0.048 J", M.energy(0.32, 0.15, 0), -0.048);
  near("5.4 τ = 0.075 N m", M.torque(0.6, 0.25, 30 * deg), 0.075);
  near("5.5(a)(ii) W = 0.66 J", M.energy(1.5, 0.22, Math.PI) - M.energy(1.5, 0.22, 0), 0.66);
  near("5.6 m = 1.28 J/T", 2000 * 4 * 1.6e-4, 1.28); near("5.6 τ = 0.048 N m", M.torque(1.28, 7.5e-2, 30 * deg), 0.048);
}

/* ---------------- Electrostatics ---------------- */
const E = load("electrostatics", "ES");
{ // Ring (Fig 1, Eq 4)
  truth("ring: E = 0 at the centre", E.ringE(1e-9, 0, 0.1) === 0);
  let best = 0, bx = 0; for (let x = 0; x <= 0.3; x += 1e-5) { const v = E.ringE(1e-9, x, 0.1); if (v > best) { best = v; bx = x; } }
  near("ring: maximum at x = R/√2", bx, 0.1 / Math.SQRT2, 0.002);
  near("ring: far field → kQ/x²", E.ringE(1e-9, 100, 0.1), E.k * 1e-9 / 1e4, 1e-5);
  const g = E.ringGeometry(1.3, 2.1, 1.9), s = [g.u1[0] + g.u2[0], g.u1[1] + g.u2[1], g.u1[2] + g.u2[2]];
  truth("Fig 1: perpendicular parts of dE and dE' cancel", Math.abs(s[1]) < 1e-12 && Math.abs(s[2]) < 1e-12);
  near("Fig 1: cos θ = x / r", g.cosTheta, 2.1 / g.r);
}
{ // Dipole (Figs 2a, 2b; Eqs 3, 6)
  const q = 1e-9, a = 0.01, r = 0.05, p = 2 * a * q;
  near("axial: difference of two Coulomb fields = 2pr/(r²−a²)² form", E.dipoleAxialExact(q, a, r), E.dipoleAxialFormula(p, a, r), 1e-9);
  const f = E.dipoleEquatorialField(q, a, r);
  truth("Fig 2b: E+ and E− have equal size", Math.abs(Math.hypot(...f.Ep) - Math.hypot(...f.Em)) < 1e-9 * Math.hypot(...f.Ep));
  truth("Fig 2b: perpendicular parts cancel, net along −x (opposite p)", Math.abs(f.net[1]) < 1e-6 * Math.hypot(...f.Ep) && f.net[0] < 0);
  near("equatorial: |net| = p/(r²+a²)^{3/2} form", Math.hypot(...f.net), E.dipoleEquatorialFormula(p, a, r), 1e-9);
  near("far field: axial / equatorial → 2", E.dipoleAxialFormula(p, a, 100) / E.dipoleEquatorialFormula(p, a, 100), 2, 1e-6);
}
{ // Torque on a dipole (Fig 3, Eqs 3, 5)
  near("couple arm = 2a sin θ (a=1.1, θ=40°): qp.y − qm.y", E.coupleArm(1.1, 40 * deg), 2 * 1.1 * Math.sin(40 * deg));
  const t = E.torqueVec(1, 1, 40 * deg); truth("Fig 3: τ = p × E points along −z for θ in (0°,180°)", t[2] < 0 && t[0] === 0 && t[1] === 0);
  near("τ = pE at 90°", E.torque(2, 3, 90 * deg), 6); near("U = −pE at 0°", E.energy(2, 3, 0), -6); near("U = +pE at 180°", E.energy(2, 3, Math.PI), 6);
}
{ // Capacitor (Fig 4, Eq 5)
  const A = 0.01, d = 1e-3, Q = 1e-9, C = E.capacitance(A, d), V = E.plateField(Q, A) * d;
  near("C = Q/V = ε0A/d", Q / V, C); near("dielectric K = 5 multiplies C by 5", E.capacitance(A, d, 5) / C, 5);
}

/* ---------------- Resultant of two forces ---------------- */
const W = load("newton", "NW");
{
  for (const [F1, F2, t] of [[30, 20, 60], [12, 25, 135], [30, 20, 0], [30, 20, 90], [30, 20, 180]]) {
    const v = W.vectors(F1, F2, t * deg), Rx = v.A[0] + v.B[0], Rz = v.A[1] + v.B[1];
    near(`R from the drawn parallelogram = Eq. (1) (F1=${F1}, F2=${F2}, θ=${t}°)`, Math.hypot(Rx, Rz), W.resultant(F1, F2, t * deg) || 1e-15);
    near(`φ from the drawn diagonal = Eq. (2) (θ=${t}°)`, Math.atan2(-Rz, Rx), W.direction(F1, F2, t * deg) || 1e-15);
  }
  near("θ = 0°: R = F1 + F2", W.resultant(30, 20, 0), 50); near("θ = 90°: R = √(F1²+F2²)", W.resultant(30, 20, 90 * deg), Math.hypot(30, 20));
  near("θ = 180°: R = |F1 − F2|", W.resultant(30, 20, Math.PI), 10);
}

/* ---------------- Three Dimensional Geometry (Class 12 Maths, Chapter 11) ---------------- */
const G = load("three-d", "G3");
{
  const s2 = Math.SQRT2, s3 = Math.sqrt(3), dcEq = (label, got, want) => want.forEach((w, i) => near(`${label} [${"lmn"[i]}]`, got[i], w || 1e-15));
  dcEq("Example 1: 90°, 60°, 30°", G.dcFromAngles(90 * deg, 60 * deg, 30 * deg), [0, 1 / 2, s3 / 2]);
  dcEq("Example 2: d.r. 2, −1, −2", G.dcFromRatios([2, -1, -2]), [2 / 3, -1 / 3, -2 / 3]);
  near("Example 3: PQ = √77", G.dist([-2, 4, -5], [1, 2, 3]), Math.sqrt(77));
  dcEq("Example 3: d.c.", G.dcTwoPoints([-2, 4, -5], [1, 2, 3]), [3 / Math.sqrt(77), -2 / Math.sqrt(77), 8 / Math.sqrt(77)]);
  truth("Example 5: A, B, C collinear", G.collinear([2, 3, -4], [1, -2, 3], [3, 8, -11]));
  dcEq("Ex 11.1 Q1: 90°, 135°, 45°", G.dcFromAngles(90 * deg, 135 * deg, 45 * deg), [0, -1 / s2, 1 / s2]);
  dcEq("Ex 11.1 Q2: equal angles", G.dcFromRatios([1, 1, 1]), [1 / s3, 1 / s3, 1 / s3]);
  dcEq("Ex 11.1 Q3: d.r. −18, 12, −4", G.dcFromRatios([-18, 12, -4]), [-9 / 11, 6 / 11, -2 / 11]);
  truth("Ex 11.1 Q4: collinear", G.collinear([2, 3, 4], [-1, -2, 1], [5, 8, 7]));
  truth("not collinear when C moves off the line", !G.collinear([2, 3, 4], [-1, -2, 1], [5, 8, 8]));
  const s17 = Math.sqrt(17), s42 = Math.sqrt(42);
  dcEq("Ex 11.1 Q5: AB", G.dcTwoPoints([3, 5, -4], [-1, 1, 2]), [-2 / s17, -2 / s17, 3 / s17]);
  dcEq("Ex 11.1 Q5: BC", G.dcTwoPoints([-1, 1, 2], [-5, -5, -2]), [-2 / s17, -3 / s17, -2 / s17]);
  dcEq("Ex 11.1 Q5: CA", G.dcTwoPoints([-5, -5, -2], [3, 5, -4]), [4 / s42, 5 / s42, -1 / s42]);
  for (const [g, p] of [[30, 40], [120, 250], [75, 0]]) {
    const d = G.dirFromPolar(g * deg, p * deg), a = G.angles(d);
    near(`l²+m²+n² = 1 (γ=${g}°, φ=${p}°)`, d[0] ** 2 + d[1] ** 2 + d[2] ** 2, 1);
    near(`γ read back (γ=${g}°)`, a[2] / deg, g);
    near(`reversed line: α → 180° − α (γ=${g}°)`, G.angles(d.map((x) => -x))[0] / deg, 180 - a[0] / deg);
  }
  dcEq("Example 6: point at λ = 1", G.point([5, 2, -4], [3, 2, -8], 1), [8, 4, -12]);
  near("Example 7: cos θ = 19/21", G.cosAngle([1, 2, 2], [3, 2, 6]), 19 / 21);
  near("Example 8: cos θ = 8√3/15", G.cosAngle([3, 5, 4], [1, 1, 2]), 8 * s3 / 15);
  near("sin² + cos² = 1 (Example 8)", G.sinAngle([3, 5, 4], [1, 1, 2]) ** 2 + G.cosAngle([3, 5, 4], [1, 1, 2]) ** 2, 1);
  near("Fig 11.5 room 1 × 3 × 2: SD(GE, DB) = 6/7", G.roomSD(1, 3, 2), 6 / 7);
  near("room formula lwh/√(w²h²+l²h²+l²w²) (2 × 5 × 3)", G.roomSD(2, 5, 3), 30 / Math.sqrt(225 + 36 + 100));
  near("Example 9: d = 10/√59", G.sdSkew([1, 1, 0], [2, -1, 1], [2, 1, -1], [3, -5, 2]), 10 / Math.sqrt(59));
  near("Example 10: d = √293/7", G.sdParallel([1, 2, -4], [3, 3, -5], [2, 3, 6]), Math.sqrt(293) / 7);
  near("Cartesian determinant form = vector form (Example 9)", Math.abs(G.det3([1, 0, -1], [2, -1, 1], [3, -5, 2])) / G.len(G.cross([2, -1, 1], [3, -5, 2])), 10 / Math.sqrt(59));
  const f = G.feet([1, 1, 0], [2, -1, 1], [2, 1, -1], [3, -5, 2]), pq = G.sub(f.Q, f.P);
  near("feet: |PQ| = shortest distance (Example 9)", G.len(pq), 10 / Math.sqrt(59));
  truth("feet: PQ ⟂ both lines", Math.abs(G.dot(pq, [2, -1, 1])) < 1e-9 && Math.abs(G.dot(pq, [3, -5, 2])) < 1e-9);
  // Exercise 11.2
  truth("Ex 11.2 Q1: mutually perpendicular", [[[12, -3, -4], [4, 12, 3]], [[4, 12, 3], [3, -4, 12]], [[12, -3, -4], [3, -4, 12]]].every(([a, b]) => G.dot(a, b) === 0));
  truth("Ex 11.2 Q2: perpendicular", G.dot(G.sub([3, 4, -2], [1, -1, 2]), G.sub([3, 5, 6], [0, 3, 2])) === 0);
  truth("Ex 11.2 Q3: parallel", G.parallel(G.sub([2, 3, 4], [4, 7, 8]), G.sub([1, 2, 5], [-1, -2, 1])));
  near("Ex 11.2 Q8(i): cos θ = 19/21", G.cosAngle([3, 2, 6], [1, 2, 2]), 19 / 21);
  near("Ex 11.2 Q8(ii): cos θ = 8√3/15", G.cosAngle([1, -1, -2], [3, -5, -4]), 8 * s3 / 15);
  near("Ex 11.2 Q9(i): cos θ = 26/(9√38)", G.cosAngle([2, 5, -3], [-1, 8, 4]), 26 / (9 * Math.sqrt(38)));
  near("Ex 11.2 Q9(ii): cos θ = 2/3", G.cosAngle([2, 2, 1], [4, 1, 8]), 2 / 3);
  { const p = 70 / 11; near("Ex 11.2 Q10: p = 70/11 makes them perpendicular", G.dot([-3, 2 * p / 7, 2], [-3 * p / 7, 1, -5]) + 1, 1); }
  truth("Ex 11.2 Q11: perpendicular", G.dot([7, -5, 1], [1, 2, 3]) === 0);
  near("Ex 11.2 Q12: d = 3/√2", G.sdSkew([1, 2, 1], [1, -1, 1], [2, -1, -1], [2, 1, 2]), 3 / s2);
  near("Ex 11.2 Q13: d = 2√29", G.sdSkew([-1, -1, -1], [7, -6, 1], [3, 5, 7], [1, -2, 1]), 2 * Math.sqrt(29));
  near("Ex 11.2 Q14: d = 3/√19", G.sdSkew([1, 2, 3], [1, -3, 2], [4, 5, 6], [2, 3, 1]), 3 / Math.sqrt(19));
  near("Ex 11.2 Q15: d = 8/√29", G.sdSkew([1, -2, 3], [-1, 1, -2], [1, -1, -1], [1, 2, -2]), 8 / Math.sqrt(29));
  // Miscellaneous
  truth("Misc Q1: a(b−c)+b(c−a)+c(a−b) = 0 → 90°", [[1, 2, 3], [-4, 7, 0.5]].every(([a, b, c]) => Math.abs(G.dot([a, b, c], [b - c, c - a, a - b])) < 1e-12));
  { const k = -10 / 7; near("Misc Q3: k = −10/7 makes them perpendicular", G.dot([-3, 2 * k, 2], [3 * k, 1, -5]) + 1, 1); }
  near("Misc Q4: d = 9", G.sdSkew([6, 2, 2], [1, -2, 2], [-4, 0, -1], [3, -2, -2]), 9);
  { const n5 = G.cross([3, -16, 7], [3, 8, -5]); truth("Misc Q5: direction ∥ (2, 3, 6)", G.parallel(n5, [2, 3, 6])); }
  // More numericals (page 20)
  near("N1: cos²γ = 1/4", 1 - Math.cos(45 * deg) ** 2 - Math.cos(60 * deg) ** 2, 1 / 4);
  dcEq("N2: d.c. 2/3, 2/3, 1/3", G.dcTwoPoints([1, -2, 3], [3, 0, 4]), [2 / 3, 2 / 3, 1 / 3]);
  truth("N3: λ = −1 collinear", G.collinear([1, 2, 3], [2, 3, 5], [-1, 0, -1]));
  near("N4: cos θ = 1/2", G.cosAngle([1, -1, 0], [1, 0, -1]), 1 / 2);
  { const k = -5 / 2; near("N5: k = −5/2 perpendicular", G.dot([2, k, 2], [5, 2, k]) + 1, 1); }
  near("N6: x-axis and vertical line through (0,1,0): d = 1", G.sdSkew([0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]), 1);
  near("N7: d = 2√2", G.sdParallel([0, 0, 0], [3, 0, 0], [1, 2, 2]), 2 * s2);
  near("N8: lines intersect (d = 0)", G.sdSkew([1, 2, 3], [2, 3, 4], [4, 1, 0], [5, 2, 1]) + 1, 1);
  dcEq("N8: meeting point (−1,−1,−1) on line 1 at λ = −1", G.point([1, 2, 3], [2, 3, 4], -1), [-1, -1, -1]);
  dcEq("N8: meeting point on line 2 at μ = −1", G.point([4, 1, 0], [5, 2, 1], -1), [-1, -1, -1]);
}

console.log(`\n${n - fails}/${n} checks passed`);
process.exit(fails ? 1 : 0);
