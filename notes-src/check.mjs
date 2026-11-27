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

console.log(`\n${n - fails}/${n} checks passed`);
process.exit(fails ? 1 : 0);
