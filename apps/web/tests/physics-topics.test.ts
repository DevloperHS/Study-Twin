import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHEMISTRY_TOPICS } from "@/src/data/chemistry-topics";
import { PHYSICS_TOPICS } from "@/src/data/physics-topics";
import { isExternal, notesUrl, readerEntries, readerEntry, readerHref, topicsFor } from "@/lib/topics";

const ALL = [...PHYSICS_TOPICS, ...CHEMISTRY_TOPICS];

describe("topic data", () => {
  it("has kebab-case ids that are unique across subjects (they are Reader URLs)", () => {
    const ids = ALL.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("points every Reader topic at a notes page that exists, or an https URL", () => {
    for (const t of ALL) {
      if (t.notes.status !== "reader") continue;
      if (isExternal(t.notes.src)) expect(new URL(t.notes.src).protocol).toBe("https:");
      else expect(existsSync(join(process.cwd(), "public", t.notes.src))).toBe(true);
    }
  });

  it("lists Physics as Electrostatics, Magnetism and Newton's Laws, all in the Reader", () => {
    expect(topicsFor("Physics").map((t) => [t.id, t.notes.status])).toEqual([
      ["electrostatics", "reader"],
      ["magnetism", "reader"],
      ["newtons-laws-of-motion", "reader"],
    ]);
  });

  it("lists Chemistry: The Solid State, with a Voids shortcut to page 6", () => {
    const [solid] = topicsFor("Chemistry");
    expect(solid).toMatchObject({ id: "solid-state", title: "The Solid State", source: "NCERT Class 12, Unit 1" });
    expect(solid.notes).toEqual({
      status: "reader",
      buttonLabel: "Open notes",
      src: "/notes/solid-state.html",
      sections: [{ label: "Voids", page: 6 }],
    });
  });

  it("lists Three Dimensional Geometry for Maths and has no topics yet for Biology", () => {
    expect(topicsFor("Maths").map((t) => t.id)).toEqual(["three-dimensional-geometry"]);
    expect(topicsFor("Biology")).toEqual([]);
  });

  it("keeps page 6 of the Solid State notes about voids", () => {
    const html = readFileSync(join(process.cwd(), "public/notes/solid-state.html"), "utf8");
    expect(html).toMatch(/<section class="page" id="p6">[^]*?<h1[^>]*>Voids — Tetrahedral and Octahedral<\/h1>/);
    expect(html).toContain("/page(\\d+)/.exec(location.hash");
  });
});

describe("reader links", () => {
  it("finds every Reader topic by slug", () => {
    expect(readerEntries().map((e) => `${e.subject.id}/${e.topic.id}`)).toEqual([
      "Physics/electrostatics",
      "Physics/magnetism",
      "Physics/newtons-laws-of-motion",
      "Chemistry/solid-state",
      "Maths/three-dimensional-geometry",
    ]);
    expect(readerEntry("solid-state")?.src).toBe("/notes/solid-state.html");
    expect(readerEntry("electrostatics")?.src).toBe("/notes/electrostatics.html");
    expect(readerEntry("nope")).toBeUndefined();
  });

  it("builds /reader URLs", () => {
    expect(readerHref("solid-state")).toBe("/reader/solid-state");
    expect(readerHref("solid-state", 6)).toBe("/reader/solid-state?page=6");
  });

  it("turns ?page=6 into #page6 and ignores anything else", () => {
    expect(notesUrl("/notes/solid-state.html", "6")).toBe("/notes/solid-state.html#page6");
    expect(notesUrl("/notes/solid-state.html", null)).toBe("/notes/solid-state.html");
    for (const bad of ["0", "-1", "abc", "6#x", "1e3", "", "99999"]) {
      expect(notesUrl("/notes/solid-state.html", bad)).toBe("/notes/solid-state.html");
    }
  });

  it("knows which notes are on another site", () => {
    expect(isExternal("https://claude.ai/artifact/x")).toBe(true);
    expect(isExternal("/notes/solid-state.html")).toBe(false);
  });
});
