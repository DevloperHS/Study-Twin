import { describe, expect, it } from "vitest";
import { validate, type Schema } from "@/visuals/validate";
import { WIDGET_SCHEMAS, WIDGET_IDS } from "@/visuals/schemas";

// A small seeded generator so the "generated values" are the same on every run.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function valid(schema: Schema, r: () => number): unknown {
  if (schema.enum) return schema.enum[Math.floor(r() * schema.enum.length)];
  switch (schema.type) {
    case "number": return (schema.minimum ?? 0) + r() * ((schema.maximum ?? 1) - (schema.minimum ?? 0));
    case "integer": return Math.floor((schema.minimum ?? 0) + r() * ((schema.maximum ?? 10) - (schema.minimum ?? 0) + 1));
    case "boolean": return r() < 0.5;
    case "string": return "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";
    case "array": {
      const n = (schema.minItems ?? 0) + Math.floor(r() * ((schema.maxItems ?? 3) - (schema.minItems ?? 0) + 1));
      return Array.from({ length: n }, () => valid(schema.items!, r));
    }
    default: {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(schema.properties ?? {})) if ((schema.required ?? []).includes(k) || r() < 0.7) o[k] = valid(v, r);
      return o;
    }
  }
}

describe("validator", () => {
  it("accepts and rejects basic shapes", () => {
    const s: Schema = { type: "object", additionalProperties: false, required: ["a"], properties: { a: { type: "number", minimum: 0, maximum: 1 } } };
    expect(validate(s, { a: 0.5 }).ok).toBe(true);
    expect(validate(s, { a: 2 }).ok).toBe(false);
    expect(validate(s, { a: Number.NaN }).ok).toBe(false);
    expect(validate(s, {}).ok).toBe(false);
    expect(validate(s, { a: 1, b: 2 }).ok).toBe(false);
    expect(validate(s, "x").ok).toBe(false);
  });
});

describe.each(WIDGET_IDS)("%s params schema", (id) => {
  const schema = WIDGET_SCHEMAS[id];
  it("accepts 200 generated valid values", () => {
    const r = rng(7);
    for (let i = 0; i < 200; i++) {
      const v = valid(schema, r);
      const res = validate(schema, v);
      expect(res.ok, JSON.stringify(v) + " " + JSON.stringify(res)).toBe(true);
    }
  });
  it("rejects values outside the fixed ranges, unknown keys, wrong types and code-looking strings", () => {
    const r = rng(11);
    for (let i = 0; i < 50; i++) {
      const v = valid(schema, r) as Record<string, unknown>;
      expect(validate(schema, { ...v, evil: "x" }).ok).toBe(false);
      expect(validate(schema, null).ok).toBe(false);
      expect(validate(schema, []).ok).toBe(false);
      for (const [k, p] of Object.entries(schema.properties ?? {})) {
        if (p.type === "number" || p.type === "integer") {
          expect(validate(schema, { ...v, [k]: (p.maximum ?? 0) + 1 }).ok).toBe(false);
          expect(validate(schema, { ...v, [k]: (p.minimum ?? 0) - 1 }).ok).toBe(false);
          expect(validate(schema, { ...v, [k]: "1" }).ok).toBe(false);
        }
        if (p.enum) {
          expect(validate(schema, { ...v, [k]: "<img src=x onerror=alert(1)>" }).ok).toBe(false);
          expect(validate(schema, { ...v, [k]: "constructor" }).ok).toBe(false);
        }
        if (p.format === "uuid") expect(validate(schema, { ...v, [k]: "1); alert(1" }).ok).toBe(false);
      }
    }
  });
  it("has no free-form string anywhere", () => {
    const walk = (s: Schema) => {
      if (s.type === "string") expect(Boolean(s.enum) || s.format === "uuid").toBe(true);
      Object.values(s.properties ?? {}).forEach(walk);
      if (s.items) walk(s.items);
    };
    walk(schema);
  });
});
