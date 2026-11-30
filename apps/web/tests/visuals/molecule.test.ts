import { describe, expect, it } from "vitest";
import { atomNote, bondAngles, bonds, geometry, HYBRIDISATION, items3D } from "@/src/visuals/molecule-viewer/math";
import { SHAPES } from "@/src/visuals/molecule-viewer/schema";

const COUNT = { linear: 2, trigonal_planar: 3, tetrahedral: 4, trigonal_bipyramidal: 5, octahedral: 6, square_planar: 4 } as const;
const ANGLES = {
  linear: [180],
  trigonal_planar: [120],
  tetrahedral: [109.5],
  trigonal_bipyramidal: [90, 120, 180],
  octahedral: [90, 180],
  square_planar: [90, 180],
} as const;

describe("molecule geometry", () => {
  it.each(SHAPES)("%s has the right number of atoms around the centre", (s) => {
    expect(geometry(s).ligands).toHaveLength(COUNT[s]);
  });

  it.each(SHAPES)("%s: every bond has the same length and the bonds balance round the centre", (s) => {
    const ls = geometry(s).ligands;
    for (const l of ls) expect(Math.hypot(...l.pos)).toBeCloseTo(1, 9);
    const sum = ls.reduce((a, l) => [a[0] + l.pos[0], a[1] + l.pos[1], a[2] + l.pos[2]], [0, 0, 0]);
    expect(Math.hypot(...sum)).toBeLessThan(1e-9);
  });

  it.each(SHAPES)("%s has the textbook bond angles", (s) => {
    expect(bondAngles(s)).toEqual([...ANGLES[s]]);
  });

  it("names the hybridisation of each shape", () => {
    expect(HYBRIDISATION).toEqual({
      linear: "sp",
      trigonal_planar: "sp2",
      tetrahedral: "sp3",
      trigonal_bipyramidal: "sp3d",
      octahedral: "sp3d2",
      square_planar: "dsp2",
    });
  });

  it("joins every outer atom to the centre", () => {
    for (const s of SHAPES) expect(bonds(s)).toHaveLength(COUNT[s]);
    expect(bonds("tetrahedral")[0]).toEqual(["c", "l1"]);
  });

  it("gives every atom a note; the centre's note names its hybridisation and angles", () => {
    for (const s of SHAPES) {
      const note = atomNote(s, "c");
      expect(note).toContain(HYBRIDISATION[s]);
      for (const l of geometry(s).ligands) expect(atomNote(s, l.id).length).toBeGreaterThan(20);
    }
    expect(atomNote("tetrahedral", "c")).toContain("109.5");
    expect(atomNote("octahedral", "zzz")).toBe("");
  });

  it("builds the 3D items: a larger dark centre and lighter outer atoms", () => {
    const items = items3D("octahedral");
    expect(items).toHaveLength(7);
    const c = items.find((i) => i.id === "c")!;
    expect(c.r).toBeGreaterThan(items.find((i) => i.id === "l1")!.r);
    expect(c.tone).toBe("dark");
  });
});
