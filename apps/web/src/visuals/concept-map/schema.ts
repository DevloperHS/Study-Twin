import type { Schema } from "../validate";

const SLUG = "^[a-z0-9][a-z0-9._-]*$";

// The API treats core.concept-map as built in with exactly these two optional parameters (ids only).
export const conceptMapSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "core.concept-map params",
  description: "Which concepts to draw: a subject, a chapter, or both. Ids only; no free text.",
  type: "object",
  additionalProperties: false,
  properties: {
    subject: { type: "string", pattern: SLUG, maxLength: 120, description: "Subject slug, for example maths." },
    chapter: { type: "string", pattern: SLUG, maxLength: 120, description: "Chapter slug or id, for example differentiation." },
  },
};
