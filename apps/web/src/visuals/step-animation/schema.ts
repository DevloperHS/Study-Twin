import type { Schema } from "../validate";

export const PROCESSES = ["replication", "transcription", "cut_and_join"] as const;

export const stepAnimationSchema: Schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "bio.step-animation.params",
  title: "Step animation parameters",
  type: "object",
  additionalProperties: false,
  required: ["process"],
  properties: {
    process: { type: "string", enum: [...PROCESSES] },
  },
};
