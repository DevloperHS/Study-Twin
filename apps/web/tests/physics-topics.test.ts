import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PHYSICS_TOPICS } from "@/src/data/physics-topics";
import { inAppTopics, topicById } from "@/lib/topics";

describe("physics topics data", () => {
  it("has unique kebab-case ids", () => {
    const ids = PHYSICS_TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("links outside the app only to https URLs", () => {
    for (const t of PHYSICS_TOPICS) {
      if (t.notes.status === "external") expect(new URL(t.notes.href).protocol).toBe("https:");
    }
  });

  it("points in-app notes at a page that exists under public/notes", () => {
    for (const t of PHYSICS_TOPICS) {
      if (t.notes.status !== "in-app") continue;
      expect(t.notes.src).toMatch(/^\/notes\/[a-z0-9-]+\/index\.html$/);
      expect(existsSync(join(process.cwd(), "public", t.notes.src))).toBe(true);
    }
  });

  it("opens Magnetism inside the app", () => {
    expect(topicById("Physics", "magnetism")?.notes).toMatchObject({ status: "in-app", src: "/notes/magnetism/index.html" });
    expect(inAppTopics().map((t) => `${t.subject}/${t.topic.id}`)).toEqual(["Physics/magnetism"]);
  });
});
