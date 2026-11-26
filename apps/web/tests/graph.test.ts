import { describe, expect, it } from "vitest";
import { layers } from "@/components/app/PrerequisiteGraph";

const c = (id: string) => ({ id, name: id, difficulty: 1, chapter_id: "ch" });
describe("prerequisite graph layers", () => {
  it("puts each concept one row below its deepest prerequisite", () => {
    const rows = layers({ chapter_id: "ch", concepts: [c("chain"), c("limit"), c("deriv"), c("power")], edges: [
      { concept_id: "deriv", prerequisite_id: "limit" },
      { concept_id: "power", prerequisite_id: "deriv" },
      { concept_id: "chain", prerequisite_id: "deriv" },
      { concept_id: "chain", prerequisite_id: "power" },
    ] } as never);
    expect(rows.map((r) => r.map((x) => x.id))).toEqual([["limit"], ["deriv"], ["power"], ["chain"]]);
  });
  it("does not loop on a cycle", () => {
    const rows = layers({ chapter_id: "ch", concepts: [c("a"), c("b")], edges: [{ concept_id: "a", prerequisite_id: "b" }, { concept_id: "b", prerequisite_id: "a" }] } as never);
    expect(rows.flat()).toHaveLength(2);
  });
});
