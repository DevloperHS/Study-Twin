import type { Schema } from "../validate";

export const fieldSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "physics.field-viewer.params",
  title: "Field viewer parameters",
  type: "object",
  additionalProperties: false,
  required: ["charges"],
  properties: {
    charges: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["x", "y", "q"],
        properties: {
          x: { type: "number", minimum: -4, maximum: 4 },
          y: { type: "number", minimum: -4, maximum: 4 },
          q: { type: "number", enum: [-2, -1, 1, 2] },
        },
      },
    },
    show_equipotentials: { type: "boolean" },
  },
};
