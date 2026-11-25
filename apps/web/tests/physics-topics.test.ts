import { describe, expect, it } from "vitest";
import { PHYSICS_TOPICS } from "@/src/data/physics-topics";

describe("physics topics data", () => {
  it("has unique kebab-case ids", () => {
    const ids = PHYSICS_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("links only to https URLs", () => {
    for (const t of PHYSICS_TOPICS) {
      if (t.notes.status === "ready") expect(new URL(t.notes.href).protocol).toBe("https:");
    }
  });
});
