import type { Schema } from "../validate";

export const SHAPES = ["linear", "trigonal_planar", "tetrahedral", "trigonal_bipyramidal", "octahedral", "square_planar"] as const;

export const moleculeSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "chem.molecule-viewer.params",
  title: "Molecule viewer parameters",
  type: "object",
  additionalProperties: false,
  required: ["shape"],
  properties: {
    shape: { type: "string", enum: [...SHAPES] },
    show_labels: { type: "boolean" },
  },
};
