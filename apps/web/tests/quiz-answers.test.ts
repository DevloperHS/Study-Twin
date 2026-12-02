/**
 * Independent answer check for every quiz question (the CI form of the old verify-<chapter>.mjs scripts).
 *
 * Each question id is listed exactly once, either in NUMERIC (the value is recomputed here from the numbers in
 * the stem, in the unit the options use) or in KEY (a piece of text that only the right option contains).
 * A new or reordered question therefore fails until someone checks its answer here. On top of that:
 * - the option at `answer` must be the one that matches the recomputed value or the key text;
 * - no other option may be within 1% of a recomputed value;
 * - when the right option is a plain number, the explanation must end up at that same number.
 */
import { describe, expect, it } from "vitest";
import { QUIZ_BANKS } from "@/src/data/quiz";
import type { Question } from "@/src/data/quiz/types";

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const NA = 6.022e23;

// ---------- Electrostatics: k = 9e9, eps0 = 8.85e-12 ----------
const k = 9e9;
const e0 = 8.85e-12;
const ringE = (Q: number, R: number, x: number) => (k * Q * x) / (x * x + R * R) ** 1.5;

// ---------- Magnetism: mu0/4pi = 1e-7 ----------
const km = 1e-7;
const mu0 = 4e-7 * Math.PI;

// ---------- Newton: resultant of two forces ----------
const res = (a: number, b: number, t: number) => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(rad(t)));
const dir = (a: number, b: number, t: number) => deg(Math.atan2(b * Math.sin(rad(t)), a + b * Math.cos(rad(t))));

/** id -> value of the right option, in the unit shown in the options. */
const NUMERIC: Record<string, number> = {
  // Electrostatics
  "es-ring-axial-component": 4 / Math.hypot(4, 3),
  "es-coulomb-point-field": (k * 2e-6) / 0.3 ** 2,
  "es-dipole-moment-value": 4e-6 * 0.02,
  "es-potential-energy-zero-angle": deg(Math.acos(0)),
  "es-potential-energy-value": -4e-8 * 5e4 * Math.cos(rad(60)),
  "es-stable-equilibrium": 0,
  "es-surface-charge-density": 4e-6 / 0.02,
  "es-ring-field-value": ringE(4e-6, 0.3, 0.4),
  "es-ring-max-position": (10 * Math.SQRT2) / Math.SQRT2,
  "es-ring-x-equals-r": ringE(1, 1, 1) / k,
  "es-gauss-flux-value": 8.85e-9 / e0,
  "es-axial-far-value": (2 * k * 5e-9) / 0.1 ** 3,
  "es-equatorial-far-value": (k * 8e-9) / 0.2 ** 3,
  "es-torque-value": 5e-8 * 2e4 * Math.sin(rad(30)),
  "es-torque-where-energy-zero": 2e-8 * 5e4 * Math.sin(rad(90)),
  "es-work-rotate-half-turn": -3e-8 * 1e4 * Math.cos(rad(180)) - -3e-8 * 1e4 * Math.cos(0),
  "es-capacitance-value": (e0 * 0.02) / 1e-3 / 1e-12,
  "es-gap-field": 8.85e-9 / (e0 * 0.01),
  "es-gap-voltage": 1e5 * 2e-3,
  "es-capacitance-combined-geometry": (2 / 0.5) * 1,
  "es-dielectric-factor": 5 * 50,
  "es-energy-density": 0.5 * e0 * 2e5 ** 2,
  "es-pillbox-flux": 1e5 * 2e-4,
  // Largest field found by a scan along the axis, not from the closed form.
  "es-ring-max-value": Math.max(...Array.from({ length: 20001 }, (_, i) => ringE(5e-6, 0.1, (i / 20000) * 0.5))),
  "es-ring-near-centre": ringE(1e-6, 0.1, 1e-3),
  "es-ring-neutralising-charge": -(ringE(125, 3, 4) / k) * 4 ** 2,
  "es-axial-exact-value": k * 2e-9 * (1 / 0.02 ** 2 - 1 / 0.08 ** 2),
  "es-equatorial-exact-value": 2 * ((k * 2e-9) / (0.04 ** 2 + 0.03 ** 2)) * (0.03 / 0.05),
  "es-equatorial-cancelling-point": Math.cbrt((k * 3e-8) / 1e4),
  "es-axial-cancelling-point": Math.cbrt((2 * k * 4e-9) / 9e3),
  "es-torque-from-couple-arm": 1e-6 * 1e4 * (0.04 * Math.sin(rad(60))),
  "es-energy-equals-torque-angle": 180 - 45,
  "es-torque-from-energy": 5e-3 * Math.sin(Math.acos(3 / 5)),
  "es-capacitor-gap-energy": 0.5 * e0 * 2e5 ** 2 * 0.02 * 1e-3,
  // Magnetism
  "mag-solenoid-moment": 400 * 2.5 * 3e-4,
  "mag-torque-find-moment": 0.08 / (0.5 * Math.sin(rad(30))),
  "mag-stable-angle": 0,
  "mag-stable-energy-value": -2.0 * 0.1 * Math.cos(0),
  "mag-axial-twice-equatorial": (2 * km) / km,
  "mag-equatorial-value": (km * 2.4) / 0.2 ** 3,
  "mag-h-independent-of-core": 600 * 2.0,
  "mag-b0-solenoid": mu0 * 500 * 4,
  "mag-half-cut-torque": (0.8 / 2) * 0.5 * Math.sin(rad(90)),
  "mag-work-0-90": 0 - -1.2 * 0.3,
  "mag-gauss-cube-sixth": -(3 - 2 + 4 - 1 + 2),
  "mag-axial-value": (km * 2 * 1.8) / 0.3 ** 3,
  "mag-axial-vs-equatorial-ratio": (2 / 0.2 ** 3) / (1 / 0.1 ** 3),
  "mag-flux-patch-value": 0.4 * 0.05 * Math.cos(rad(60)),
  "mag-core-magnetisation-value": (300 - 1) * 800 * 2.5,
  "mag-magnetising-current": (250 - 1) * 0.6,
  "mag-crossed-magnets-field": Math.hypot((2 * km * 2) / 0.1 ** 3, (km * 2) / 0.1 ** 3),
  "mag-solenoid-work-60": 500 * 2.0 * 2e-4 * 0.3 * (1 - Math.cos(rad(60))),
  "mag-energy-to-torque": (0.3 / Math.cos(rad(60))) * Math.sin(rad(60)),
  "mag-release-kinetic-energy": 0.8 * 0.5 * (1 - Math.cos(rad(60))),
  "mag-general-point-field": ((km * 3.0) / 0.1 ** 3) * Math.sqrt(1 + 3 * Math.cos(rad(60)) ** 2),
  "mag-core-flux-value": mu0 * 200 * 400 * 1.5 * 2e-4,
  "mag-superconductor-magnetisation": -1 * 1000 * 3.0,
  "mag-bowl-flux": Math.PI * 0.1 ** 2 * 0.2,
  "mag-work-by-field-120-30": 2.0 * 0.5 * (-Math.cos(rad(120)) + Math.cos(rad(30))),
  "mag-permeability-from-m-h": mu0 * (1 + 1.995e5 / 500),
  // Newton
  "nlm-resultant-perpendicular": res(3, 4, 90),
  "nlm-resultant-same-direction": res(6, 8, 0),
  "nlm-cannot-be-resultant": 14,
  "nlm-equal-forces-zero": deg(Math.acos((0 - 36 - 36) / 72)),
  "nlm-resultant-60": res(8, 6, 60),
  "nlm-equal-forces-120": res(10, 10, 120),
  "nlm-direction-perpendicular": dir(10, 10 * Math.sqrt(3), 90),
  "nlm-direction-equal-forces": dir(1, 1, 80),
  "nlm-angle-from-resultant": deg(Math.acos((37 - 9 - 16) / 24)),
  "nlm-angle-root3": deg(Math.acos((3 - 2) / 2)),
  "nlm-grid-forces": Math.hypot(40 - 10, 0 + 30),
  "nlm-find-forces-from-extremes": res((17 + 7) / 2, (17 - 7) / 2, 90),
  "nlm-sum-and-right-angle": res(6, 8, 60),
  "nlm-perpendicular-to-smaller": res(1, 2, 120),
  // Solid state
  "ss-bravais-count": 7 + 7,
  "ss-bcc-atoms": 8 / 8 + 1,
  "ss-fcc-coordination": 6 + 3 + 3,
  "ss-square-layer": 4,
  "ss-sc-efficiency": (((4 / 3) * Math.PI * 1) / 2 ** 3) * 100,
  "ss-octahedral-voids-fcc": 1 + 12 / 4,
  "ss-octahedral-radius": (Math.SQRT2 - 1) * 100,
  "ss-tetrahedral-radius": (Math.sqrt(6) / 2 - 1) * 200,
  "ss-bcc-radius": (Math.sqrt(3) * 400) / 4,
  "ss-gold-edge": 2 * Math.SQRT2 * 0.144,
  "ss-bcc-void-space": 100 - ((2 * (4 / 3) * Math.PI) / (4 / Math.sqrt(3)) ** 3) * 100,
  "ss-copper-density": (4 * 63.5) / ((3.61e-8) ** 3 * NA),
  "ss-hcp-atoms": 6,
  "ss-silver-molar-mass": (10.5 * (4.07e-8) ** 3 * NA) / (8 / 8 + 6 / 2),
  "ss-niobium-radius": ((Math.sqrt(3) / 4) * Math.cbrt((2 * 93) / (8.55 * NA))) * 1e10,
  "ss-atoms-in-mass": (208 / 7.2 / (288e-10) ** 3) * 2,
  "ss-cells-in-volume": 1 / (2 * Math.SQRT2 * 125e-10) ** 3,
  "ss-srcl2-vacancies": (1e-3 / 100) * NA,
  "ss-fcc-bcc-density-ratio": (4 / (2 * Math.SQRT2) ** 3) / (2 / (4 / Math.sqrt(3)) ** 3),
  // Three Dimensional Geometry (recomputed from the stems)
  "3d-sum-of-squares": Math.cos(rad(90)) ** 2 + Math.cos(rad(60)) ** 2 + Math.cos(rad(30)) ** 2,
  "3d-collinear-lambda": 1 + 2 * (3 - 1), // AC = 2 AB from the y and z ratios (6-2 = 2*(4-2), 11-3 = 2*(7-3))
  "3d-perpendicular-find-p": (3 * 1 + 1 * -1) / 2, // (-2, 3, 1) . (p, 1, -1) = 0
  "3d-z-axis-distance": Math.abs(1 * 1 + 1 * 1 + 0) / Math.hypot(1, 1, 0), // (k x (i - j)) . (i + j) / |k x (i - j)|
  "3d-taller-room": (1 * 3 * 4) / Math.sqrt((3 * 4) ** 2 + (1 * 4) ** 2 + (1 * 3) ** 2),
  "3d-coincident-lines": 1 + 2, // (k - 1, 2, 2) along (1, 1, 1)
};

/** id -> text that only the right option contains (for answers that are words, formulas or pairs). */
const KEY: Record<string, string> = {
  // Electrostatics
  "es-ring-centre-zero": "Zero",
  "es-ring-far-limit": "\\dfrac{Q}{x^{2}}",
  "es-ring-negative-direction": "towards the ring",
  "es-ring-perpendicular-cancel": "cancel in pairs",
  "es-dipole-moment-direction": "From $-q$ to $+q$",
  "es-axial-direction": "Along $\\vec p$",
  "es-equatorial-direction": "Opposite to $\\vec p$",
  "es-axial-equatorial-ratio": "$2 : 1$",
  "es-dipole-falloff": "partly cancel",
  "es-uniform-field-no-force": "zero, but there is a torque",
  "es-nonuniform-net-force": "net force on the dipole as well",
  "es-capacitance-independent": "Only the plate area",
  "es-charge-inner-faces": "inner face",
  "es-axial-distance-doubled": "$E/8$",
  "es-torque-direction": "Into the page",
  "es-ring-two-rings-ratio": "$4 : 3$",
  // Magnetism
  "mag-cut-pieces": "each with its own north pole and south pole",
  "mag-north-pole-definition": "geographic north",
  "mag-lines-closed-loops": "continuous closed loops",
  "mag-lines-never-cross": "two directions",
  "mag-inside-direction": "the south pole to the north pole",
  "mag-gauss-zero-flux": "=zero",
  "mag-uniform-field-no-force": "a torque but no net force",
  "mag-analog-constant": "\\dfrac{\\mu_0}{4\\pi}",
  "mag-paramagnetic-example": "Aluminium",
  "mag-susceptibility-signs": "small and negative, small and positive, large and positive",
  "mag-dia-repelled": "repelled",
  "mag-domains-align": "grow",
  "mag-hard-material": "Alnico",
  "mag-not-lines-of-force": "always normal",
  "mag-compass-axis-equator": "along $\\vec m$ on the axis and opposite",
  "mag-coil-anticlockwise-pole": "=a north pole",
  "mag-solenoid-near-field": "larger than the dipole formula",
  "mag-theta-180": "$U = +mB$, and the equilibrium is unstable",
  "mag-ferro-heated": "A paramagnet",
  "mag-distance-tripled": "$B/27$",
  "mag-needle-stable": "=A",
  "mag-needle-highest-energy": "=B",
  "mag-needle-no-equilibrium": "=D",
  "mag-monopole-flux": "$\\mu_0 q_m$",
  "mag-repulsion-both-magnets": "Both bars are magnetised",
  "mag-nail-force": "induced moment",
  "mag-radial-lines-wrong": "net flux",
  "mag-para-temperature": "saturation",
  "mag-dia-lenz": "Lenz",
  "mag-para-motion": "weak field to strong field, and is weakly attracted",
  "mag-needle-energy-ratio": "$+U_0/2$",
  "mag-dia-everywhere": "In all substances",
  "mag-sphere-in-field": "about $3\\,B_0$",
  "mag-which-bar-is-magnet": "B, because",
  // Newton
  "nlm-resultant-opposite-direction": "$4\\,\\text{N}$ east",
  "nlm-diagonal-meaning": "starts at the same point",
  "nlm-scale-both-forces": "$2$ times",
  "nlm-components": "$R_x = 20\\,\\text{N}$, $R_y = 10\\sqrt{3}",
  "nlm-ratio-max-min": "$7 : 2$",
  "nlm-resultant-increase-angle": "keeps falling",
  "nlm-closer-to-larger": "closer to the $12\\,\\text{N}$ force",
  "nlm-ratio-from-direction": "$\\sqrt{3} : 1$",
  "nlm-two-angles": "$5\\,\\text{N}$ and $3",
  "nlm-second-force-from-resultant": "$F_2 = 10\\,\\text{N}$, $\\cos",
  "nlm-smaller-than-each": "120",
  // Solid state
  "ss-order-long-short": "X is crystalline",
  "ss-amorphous-softening": "softens gradually",
  "ss-anisotropy": "differ with direction",
  "ss-ionic-conduction": "cannot move",
  "ss-ice-hydrogen-bonds": "Hydrogen bonds",
  "ss-nonpolar-molecular": "CO}_2",
  "ss-graphite-exception": "fourth electron",
  "ss-alpha-definition": "$b$ and $c$",
  "ss-hexagonal-system": "hexagonal",
  "ss-hexagonal-layer-voids": "triangular, of two kinds",
  "ss-third-layer-hcp": "ABAB",
  "ss-void-counts": "$N$ octahedral and $2N$ tetrahedral",
  "ss-formula-all-octahedral": "$\\text{XY}$",
  "ss-frenkel-naming": "Frenkel defect; the density does not change",
  "ss-n-type": "n-type",
  "ss-antiferromagnetic-naming": "antiferromagnetic",
  "ss-bands-semiconductor": "=R",
  "ss-polycrystalline": "polycrystalline",
  "ss-formula-corner-face": "$\\text{AB}_3$",
  "ss-formula-body-centre": "$\\text{PQ}$; $8$",
  "ss-tetrahedral-voids-fcc": "$8$: one in each",
  "ss-formula-hcp-tetrahedral": "$\\text{A}_4\\text{B}_3$",
  "ss-packing-order": "hcp $=$ ccp $>$ bcc $>$ simple cubic",
  "ss-schottky-crystals": "similar size",
  "ss-agbr-both-defects": "AgBr",
  "ss-f-centre": "yellow",
  "ss-metal-deficiency": "$\\text{Fe}^{3+}$",
  "ss-p-type-hole": "towards the negative plate",
  "ss-ferrimagnet-heating": "paramagnetic",
  "ss-group-13-15": "groups 13 and 15",
  "ss-semiconductor-temperature": "small gap",
  "ss-aluminium-z": "fcc, $Z = 4$",
  "ss-nickel-oxide-ratio": "$96\\%$",
  "ss-hcp-voids-half-mole": "total $9.033\\times10^{23}$; tetrahedral $6.022",
  "ss-fe2o3-void-fraction": "$\\tfrac23$",
  "ss-cation-fits-void": "An octahedral void",
  "ss-mixed-voids-formula": "$\\text{AB}_2\\text{O}_4$",
  // Three Dimensional Geometry
  "3d-dc-definition": "\\cos\\alpha",
  "3d-dc-from-angles": "$0,\\ \\tfrac12",
  "3d-dc-from-ratios": "\\tfrac67",
  "3d-x-axis": "=$1,\\ 0,\\ 0$",
  "3d-reverse-direction": "$-l",
  "3d-two-points": "\\tfrac27",
  "3d-vector-equation": "=$\\vec r=\\vec a+\\lambda\\vec b$",
  "3d-cartesian-equation": "\\frac{x-2}{3}=\\frac{y+1}{4}",
  "3d-perpendicular-test": "=perpendicular",
  "3d-skew-definition": "neither parallel nor intersecting",
  "3d-equal-angles": "{\\sqrt3}",
  "3d-angle-ratios": "\\tfrac89",
  "3d-third-angle": "$60^\\circ$ or $120^\\circ$",
  "3d-cube-shortest-distance": "=$\\tfrac{2}{\\sqrt3}$",
  "3d-skew-distance": "=$\\tfrac{1}{\\sqrt3}$",
  "3d-parallel-distance": "=$\\tfrac{\\sqrt{17}}{3}$",
  "3d-zero-triple-product": "=intersect",
  "3d-point-on-line": "$(5,\\,5,\\,14)$",
  "3d-angle-ignores-points": "\\tfrac49",
  "3d-projection-constant": "projection of ST",
  "3d-perpendicular-to-two-lines": "\\frac{x-1}{1}=\\frac{y}{-5}",
  "3d-cyclic-ratios": "=$90^\\circ$",
};

/**
 * The number an option shows, in its own unit: "$1.152\times10^{5}\,\text{N/C}$" -> 115200,
 * "$10\sqrt{3}\,\text{N}$" -> 17.32, "$\dfrac{4}{5}$" -> 0.8, "$135^{\circ}$" -> 135, "2" -> 2. NaN for words.
 * `plain` is true when the option is just a decimal number with an optional power of ten and unit.
 */
function parse(option: string): { value: number; plain: boolean } {
  const s = option
    .replace(/\\text\{[^}]*\}/g, "")
    .replace(/\^\{?\\circ\}?/g, "")
    .replace(/\\,|\$|\s|\\%/g, "");
  let m = s.match(/^\\[dt]frac\{(\d+)\}\{(\d+)\}$/) ?? s.match(/^(\d+)\/(\d+)$/);
  if (m) return { value: Number(m[1]) / Number(m[2]), plain: false };
  m = s.match(/^([+-]?[\d.]*)\\sqrt\{([\d.]+)\}[A-Za-z]*$/);
  if (m) return { value: (m[1] === "" || m[1] === "+" ? 1 : m[1] === "-" ? -1 : Number(m[1])) * Math.sqrt(Number(m[2])), plain: false };
  m = s.match(/^([+-]?\d+(?:\.\d+)?)(?:\\times10\^\{?([+-]?\d+)\}?)?(?:[A-Za-z/]|\^|$)/);
  if (m) return { value: Number(m[1]) * 10 ** Number(m[2] ?? 0), plain: true };
  return { value: NaN, plain: false };
}

/** Every number written in a piece of text, for example "3.0\times10^{-5}" or "0.52". */
function numbersIn(text: string): number[] {
  const s = text.replace(/\\,/g, "");
  return Array.from(s.matchAll(/(\d+(?:\.\d+)?)(?:\\times10\^\{([+-]?\d+)\})?/g), (m) => Number(m[1]) * 10 ** Number(m[2] ?? 0));
}

const close = (a: number, b: number, rel: number) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300) || (a === 0 && b === 0);

describe("quiz answers", () => {
  const all: [string, Question][] = Object.entries(QUIZ_BANKS).flatMap(([slug, bank]) => bank.map((q) => [slug, q] as [string, Question]));

  it("lists every question exactly once, and nothing that is not in a bank", () => {
    const ids = all.map(([, q]) => q.id);
    for (const id of ids) expect(Number(id in NUMERIC) + Number(id in KEY), `${id} needs one answer check`).toBe(1);
    for (const id of [...Object.keys(NUMERIC), ...Object.keys(KEY)]) expect(ids, `unknown id ${id}`).toContain(id);
  });

  for (const [slug, q] of all) {
    it(`${slug}: ${q.id}`, () => {
      const right = q.options[q.answer];
      if (q.id in KEY) {
        // A key that starts with "=" must equal the whole option; otherwise it is a piece of it.
        const exact = KEY[q.id].startsWith("=");
        const key = exact ? KEY[q.id].slice(1) : KEY[q.id];
        const has = (o: string) => (exact ? o === key : o.includes(key));
        expect(has(right), `the marked option ${right} lacks the key ${key}`).toBe(true);
        for (const [i, o] of q.options.entries()) if (i !== q.answer) expect(has(o), `option ${"ABCD"[i]} also has the key`).toBe(false);
        return;
      }
      const want = NUMERIC[q.id];
      const got = parse(right);
      // Options are rounded to 2 or 3 significant figures, so 2% is enough to catch a wrong option.
      expect(close(got.value, want, 0.02), `marked option ${right} = ${got.value}, recomputed ${want}`).toBe(true);
      for (const [i, o] of q.options.entries()) {
        if (i === q.answer) continue;
        const v = parse(o).value;
        if (!Number.isNaN(v)) expect(close(v, want, 0.01), `option ${"ABCD"[i]} ${o} equals the answer`).toBe(false);
      }
      // The working must reach the same number that the marked option shows.
      if (got.plain) expect(numbersIn(q.explanation).some((n) => close(n, Math.abs(got.value), 0.005)), `explanation never reaches ${right}`).toBe(true);
    });
  }
});
