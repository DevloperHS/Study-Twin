// Geometry of the molecule viewer: six fixed shapes, written by people, with unit bond vectors computed here.
import type { Item3D } from "../shared/Viewer3D";
import type { SHAPES } from "./schema";

export type Shape = (typeof SHAPES)[number];
type V3 = [number, number, number];
export type Ligand = { id: string; pos: V3 };

const norm = (v: V3): V3 => {
  const m = Math.hypot(...v);
  return [v[0] / m, v[1] / m, v[2] / m];
};
const ring = (n: number, y = 0): V3[] => Array.from({ length: n }, (_, k) => [Math.cos((2 * Math.PI * k) / n), y, Math.sin((2 * Math.PI * k) / n)]);

const VECTORS: Record<Shape, V3[]> = {
  linear: [[1, 0, 0], [-1, 0, 0]],
  trigonal_planar: ring(3),
  tetrahedral: ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as V3[]).map(norm),
  trigonal_bipyramidal: [[0, 1, 0], [0, -1, 0], ...ring(3)],
  octahedral: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
  square_planar: [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]],
};

export const SHAPE_NAME: Record<Shape, string> = {
  linear: "Linear",
  trigonal_planar: "Trigonal planar",
  tetrahedral: "Tetrahedral",
  trigonal_bipyramidal: "Trigonal bipyramidal",
  octahedral: "Octahedral",
  square_planar: "Square planar",
};

export const HYBRIDISATION: Record<Shape, string> = {
  linear: "sp",
  trigonal_planar: "sp2",
  tetrahedral: "sp3",
  trigonal_bipyramidal: "sp3d",
  octahedral: "sp3d2",
  square_planar: "dsp2",
};

const EXAMPLE: Record<Shape, string> = {
  linear: "For example BeCl2 and CO2.",
  trigonal_planar: "For example BF3.",
  tetrahedral: "For example CH4, and the coordination ion [NiCl4]2−.",
  trigonal_bipyramidal: "For example PCl5.",
  octahedral: "For example SF6, and the coordination ions [Fe(CN)6]3− (inner orbital, d2sp3) and [FeF6]3− (outer orbital, sp3d2).",
  square_planar: "For example the coordination ion [Ni(CN)4]2−.",
};

export function geometry(shape: Shape): { ligands: Ligand[] } {
  return { ligands: VECTORS[shape].map((pos, i) => ({ id: `l${i + 1}`, pos })) };
}

/** The distinct angles between pairs of bonds, in degrees, smallest first. */
export function bondAngles(shape: Shape): number[] {
  const v = VECTORS[shape];
  const set = new Set<number>();
  for (let i = 0; i < v.length; i++)
    for (let j = i + 1; j < v.length; j++) {
      const dot = v[i][0] * v[j][0] + v[i][1] * v[j][1] + v[i][2] * v[j][2];
      set.add(Math.round(((Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI) * 10) / 10);
    }
  return [...set].sort((a, b) => a - b);
}

export const bonds = (shape: Shape): [string, string][] => geometry(shape).ligands.map((l) => ["c", l.id]);

export function atomNote(shape: Shape, id: string): string {
  const n = VECTORS[shape].length;
  const hyb = HYBRIDISATION[shape];
  if (id === "c") {
    const angles = bondAngles(shape).join(", ");
    return `Central atom: ${hyb} hybridised. ${n} hybrid orbitals point to the ${n} outer atoms, giving a ${SHAPE_NAME[shape].toLowerCase()} shape with bond angles of ${angles} degrees. ${EXAMPLE[shape]}`;
  }
  if (!geometry(shape).ligands.some((l) => l.id === id)) return "";
  return `Outer atom ${id.slice(1)}: it bonds to the central atom by overlapping with one of the ${n} ${hyb} hybrid orbitals.`;
}

const TONES: Item3D["tone"][] = ["light", "mid"];
export function items3D(shape: Shape): Item3D[] {
  return [
    { id: "c", x: 0, y: 0, z: 0, r: 0.42, tone: "dark" },
    ...geometry(shape).ligands.map((l, i) => ({ id: l.id, x: l.pos[0], y: l.pos[1], z: l.pos[2], r: 0.28, tone: TONES[i % 2] })),
  ];
}
