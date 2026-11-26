import type { Schema } from "../validate";

export const TANGENT_FUNCTIONS = ["x2", "x3", "sinx", "ex", "lnx"] as const;

// Same keys as the seed schema the API shipped (function, x, h), with ln x added to the whitelist.
export const tangentSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "maths.tangent-explorer params",
  description: "Secant line becoming the tangent as h shrinks. Every value has a fixed range; no free text.",
  type: "object",
  additionalProperties: false,
  required: ["function", "x", "h"],
  properties: {
    function: { enum: [...TANGENT_FUNCTIONS], description: "Which curve to draw." },
    x: { type: "number", minimum: -3, maximum: 3, description: "Where the tangent is wanted." },
    h: { type: "number", minimum: 0.001, maximum: 2, description: "Starting gap between the two points." },
  },
  start_cases: {},
};
