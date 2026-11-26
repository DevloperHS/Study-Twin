import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WIDGET_IDS, WIDGET_SCHEMAS } from "@/visuals/schemas";

// content/schema/widgets/<id>.params.schema.json is generated from the typed schema (single source of truth).
// Run `UPDATE_WIDGET_SCHEMAS=1 npx vitest run tests/visuals/schema-files.test.ts` after changing a schema.
const DIR = path.resolve(__dirname, "../../../../content/schema/widgets");

describe("widget schema files", () => {
  if (process.env.UPDATE_WIDGET_SCHEMAS) {
    it("writes the files", () => {
      mkdirSync(DIR, { recursive: true });
      for (const id of WIDGET_IDS) writeFileSync(path.join(DIR, `${id}.params.schema.json`), JSON.stringify(WIDGET_SCHEMAS[id], null, 2) + "\n");
    });
  }
  it.each(WIDGET_IDS)("%s file matches the typed schema", (id) => {
    const file = path.join(DIR, `${id}.params.schema.json`);
    expect(existsSync(file), `${file} is missing`).toBe(true);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(WIDGET_SCHEMAS[id])));
  });
});
