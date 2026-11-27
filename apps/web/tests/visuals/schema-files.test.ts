import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WIDGET_IDS, WIDGET_SCHEMAS } from "@/src/visuals/schemas";

// content/schema/widgets/<id>.params.schema.json is generated from the typed schema (single source of truth).
// Run `UPDATE_WIDGET_SCHEMAS=1 npx vitest run tests/visuals/schema-files.test.ts` after changing a schema.
// core.concept-map is built in on the API side (its parameters are fixed there, a schema file for it is refused by an API test),
// so it has a typed schema here but no file.
const DIR = path.resolve(__dirname, "../../../../content/schema/widgets");
const BUILT_IN = "core.concept-map";
const FILES = WIDGET_IDS.filter((id) => id !== BUILT_IN);

describe("widget schema files", () => {
  if (process.env.UPDATE_WIDGET_SCHEMAS) {
    it("writes the files", () => {
      mkdirSync(DIR, { recursive: true });
      for (const id of FILES) writeFileSync(path.join(DIR, `${id}.params.schema.json`), JSON.stringify(WIDGET_SCHEMAS[id], null, 2) + "\n");
    });
  }
  it.each(FILES)("%s file matches the typed schema", (id) => {
    const file = path.join(DIR, `${id}.params.schema.json`);
    expect(existsSync(file), `${file} is missing`).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(WIDGET_SCHEMAS[id])));
  });
  it("the built-in concept map has no file", () => {
    expect(existsSync(path.join(DIR, `${BUILT_IN}.params.schema.json`))).toBe(false);
  });
});
