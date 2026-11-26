import type { Schema } from "../validate";

export const SUBJECTS = ["maths", "physics", "chemistry", "biology"] as const;

export const conceptMapSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "core.concept-map.params",
  title: "Concept map parameters",
  type: "object",
  additionalProperties: false,
  required: ["chapter_id", "subject"],
  properties: {
    chapter_id: { type: "string", format: "uuid" },
    subject: { type: "string", enum: [...SUBJECTS] },
    initial_view: { type: "string", enum: ["map", "list"] },
  },
};
