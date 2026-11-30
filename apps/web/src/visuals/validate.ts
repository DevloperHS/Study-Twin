// A tiny validator for the JSON Schema subset the widget parameter schemas use (the same subset the API checks
// content with, see apps/api/content_topic/widgets.py). It never compiles anything to code (no eval, no new Function).
// Strings must be an enum or match a pattern: free text never reaches a widget.

export type Schema = {
  type?: "object" | "array" | "number" | "integer" | "string" | "boolean" | "null";
  enum?: (string | number | boolean)[];
  const?: string | number | boolean;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minItems?: number;
  maxItems?: number;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: boolean;
  anyOf?: Schema[];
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

const OK: Result = { ok: true };
const fail = (path: string, message: string): Result => ({ ok: false, path, message });
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function validate(schema: Schema, value: unknown, path = "$"): Result {
  if (schema.anyOf && !schema.anyOf.some((s) => validate(s, value, path).ok)) return fail(path, "matches none of the allowed shapes");
  if (schema.enum && !schema.enum.some((e) => e === value)) return fail(path, "not one of the allowed values");
  if (has(schema, "const") && value !== schema.const) return fail(path, "not the allowed value");
  switch (schema.type) {
    case "number":
    case "integer": {
      if (typeof value !== "number" || !Number.isFinite(value)) return fail(path, "must be a finite number");
      if (schema.type === "integer" && !Number.isInteger(value)) return fail(path, "must be a whole number");
      if (schema.minimum !== undefined && value < schema.minimum) return fail(path, `must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && value > schema.maximum) return fail(path, `must be at most ${schema.maximum}`);
      if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) return fail(path, `must be more than ${schema.exclusiveMinimum}`);
      if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) return fail(path, `must be less than ${schema.exclusiveMaximum}`);
      return OK;
    }
    case "boolean":
      return typeof value === "boolean" ? OK : fail(path, "must be true or false");
    case "null":
      return value === null ? OK : fail(path, "must be empty");
    case "string": {
      if (typeof value !== "string") return fail(path, "must be text");
      if (!schema.enum && !schema.pattern && !has(schema, "const")) return fail(path, "free text is not allowed");
      if (schema.maxLength !== undefined && value.length > schema.maxLength) return fail(path, "is too long");
      if (schema.minLength !== undefined && value.length < schema.minLength) return fail(path, "is too short");
      // A pattern is data written by a widget author and checked by the API; RegExp never runs it as code.
      if (schema.pattern && !new RegExp(schema.pattern).test(value)) return fail(path, "does not match the allowed pattern");
      return OK;
    }
    case "array": {
      if (!Array.isArray(value)) return fail(path, "must be a list");
      if (schema.minItems !== undefined && value.length < schema.minItems) return fail(path, `needs at least ${schema.minItems} items`);
      if (schema.maxItems !== undefined && value.length > schema.maxItems) return fail(path, `allows at most ${schema.maxItems} items`);
      for (let i = 0; i < value.length; i++) {
        const r = validate(schema.items ?? {}, value[i], `${path}[${i}]`);
        if (!r.ok) return r;
      }
      return OK;
    }
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) return fail(path, "must be an object");
      const obj = value as Record<string, unknown>;
      const props = schema.properties ?? {};
      for (const k of schema.required ?? []) if (!has(obj, k)) return fail(`${path}.${k}`, "is required");
      for (const k of Object.keys(obj)) {
        if (!has(props, k)) {
          // Like the API: a key the schema does not name is refused unless the schema allows extra keys.
          if (schema.additionalProperties !== true) return fail(`${path}.${k}`, "is not a parameter of this widget");
          continue;
        }
        const r = validate(props[k], obj[k], `${path}.${k}`);
        if (!r.ok) return r;
      }
      return OK;
    }
    default:
      return OK;
  }
}
