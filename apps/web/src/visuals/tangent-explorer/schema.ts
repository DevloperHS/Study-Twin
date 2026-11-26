import type { Schema } from "../validate";

export const TANGENT_FUNCTIONS = ["x2", "x3", "sinx", "ex", "lnx"] as const;

export const tangentSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "maths.tangent-explorer.params",
  title: "Tangent explorer parameters",
  type: "object",
  additionalProperties: false,
  required: ["fn"],
  properties: {
    fn: { type: "string", enum: [...TANGENT_FUNCTIONS] },
    x0: { type: "number", minimum: -3, maximum: 3 },
    h: { type: "number", minimum: 0.01, maximum: 2 },
  },
};
