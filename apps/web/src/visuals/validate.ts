// A tiny validator for the small JSON Schema subset the widget parameter schemas use.
// It never compiles anything to code (no eval, no new Function), so it is safe under a strict CSP.
// Supported (the same subset the API checks content with): type (object, array, number, integer, string, boolean),
// enum, minimum, maximum, minItems, maxItems, items, properties, required, additionalProperties false, pattern, maxLength.

export type Schema = {
  type?: "object" | "array" | "number" | "integer" | "string" | "boolean";
  enum?: (string | number | boolean)[];
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  start_cases?: Record<string, unknown>;
  default?: unknown;
  description?: string;
  title?: string;
  $schema?: string;
  $id?: string;
};

export type Result = { ok: true } | { ok: false; path: string; message: string };

const fail = (path: string, message: string): Result => ({ ok: false, path, message });

export function validate(schema: Schema, value: unknown, path = "$"): Result {
  if (schema.enum && !schema.enum.some((e) => e === value)) return fail(path, "not one of the allowed values");
  switch (schema.type) {
    case "number":
    case "integer": {
      if (typeof value !== "number" || !Number.isFinite(value)) return fail(path, "must be a finite number");
      if (schema.type === "integer" && !Number.isInteger(value)) return fail(path, "must be a whole number");
      if (schema.minimum !== undefined && value < schema.minimum) return fail(path, `must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && value > schema.maximum) return fail(path, `must be at most ${schema.maximum}`);
      return { ok: true };
    }
    case "boolean":
      return typeof value === "boolean" ? { ok: true } : fail(path, "must be true or false");
    case "string": {
      if (typeof value !== "string") return fail(path, "must be text");
      if (!schema.enum && !schema.pattern) return fail(path, "free text is not allowed");
      if (schema.maxLength !== undefined && value.length > schema.maxLength) return fail(path, "is too long");
      if (schema.minLength !== undefined && value.length < schema.minLength) return fail(path, "is too short");
      // A schema pattern is data written by a widget author and checked by the API; a RegExp never runs it as code.
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) return fail(path, "does not match the allowed pattern");
      return { ok: true };
    }
    case "array": {
      if (!Array.isArray(value)) return fail(path, "must be a list");
      if (schema.minItems !== undefined && value.length < schema.minItems) return fail(path, `needs at least ${schema.minItems} items`);
      if (schema.maxItems !== undefined && value.length > schema.maxItems) return fail(path, `allows at most ${schema.maxItems} items`);
      for (let i = 0; i < value.length; i++) {
        const r = validate(schema.items ?? {}, value[i], `${path}[${i}]`);
        if (!r.ok) return r;
      }
      return { ok: true };
    }
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return fail(path, "must be an object");
      const obj = value as Record<string, unknown>;
      const props = schema.properties ?? {};
      for (const k of schema.required ?? []) if (!Object.prototype.hasOwnProperty.call(obj, k)) return fail(`${path}.${k}`, "is required");
      for (const k of Object.keys(obj)) {
        if (!Object.prototype.hasOwnProperty.call(props, k)) {
          if (schema.additionalProperties === false) return fail(`${path}.${k}`, "is not allowed");
          continue;
        }
        const r = validate(props[k], obj[k], `${path}.${k}`);
        if (!r.ok) return r;
      }
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}
