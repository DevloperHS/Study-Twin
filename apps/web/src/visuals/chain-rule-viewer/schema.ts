import type { Schema } from "../validate";

export const OUTER = ["sin", "square", "exp", "cube"] as const;
export const INNER = ["x2", "two_x_plus_1", "x3"] as const;

export const chainRuleSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "maths.chain-rule-viewer.params",
  title: "Chain rule viewer parameters",
  type: "object",
  additionalProperties: false,
  required: ["outer", "inner"],
  properties: {
    outer: { type: "string", enum: [...OUTER] },
    inner: { type: "string", enum: [...INNER] },
    x: { type: "number", minimum: -2, maximum: 2 },
  },
};
