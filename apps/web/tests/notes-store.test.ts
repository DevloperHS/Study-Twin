import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { addFromServer, clearNotes, listNotes, markSynced, pendingNotes, saveNote, updateNote } from "@/lib/notes-store";

beforeEach(async () => {
  await clearNotes();
});

describe("notes store (IndexedDB)", () => {
  it("saves a note and lists it newest first", async () => {
    await saveNote({ text: "first", blockId: "b1", conceptId: "c1", source: "explanation" });
    await saveNote({ text: "second", blockId: "b2", conceptId: "c1", source: "formula" });
    const notes = await listNotes();
    expect(notes.map((n) => n.text)).toEqual(["second", "first"]);
    expect(notes[0].synced).toBe(false);
  });

  it("links a note back to its lesson spot", async () => {
    const n = await saveNote({ text: "x", blockId: "b9", conceptId: "c9", source: "example" });
    expect(n.blockId).toBe("b9");
    expect(n.conceptId).toBe("c9");
  });

  it("edits a note and marks it unsynced again", async () => {
    const n = await saveNote({ text: "old", blockId: "b", conceptId: "c", source: "line" });
    await markSynced(n.id, "server-1");
    const edited = await updateNote(n.id, "new text");
    expect(edited.text).toBe("new text");
    expect(edited.synced).toBe(false);
    expect(edited.serverId).toBe("server-1");
  });

  it("lists notes waiting to be sent", async () => {
    const a = await saveNote({ text: "a", blockId: "b", conceptId: "c", source: "line" });
    await saveNote({ text: "b", blockId: "b", conceptId: "c", source: "line" });
    await markSynced(a.id, "s1");
    expect((await pendingNotes()).map((n) => n.text)).toEqual(["b"]);
  });

  it("refuses an empty note", async () => {
    await expect(saveNote({ text: "   ", blockId: "b", conceptId: "c", source: "line" })).rejects.toThrow();
  });
});

describe("notes that come from the server", () => {
  it("adds a server note once, as already synced", async () => {
    const input = { serverId: "srv-1", text: "from server", blockId: "b1", conceptId: "c1", source: "explanation" as const, createdAt: 1000 };
    await addFromServer(input);
    await addFromServer(input);
    const notes = await listNotes();
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ text: "from server", synced: true, serverId: "srv-1" });
  });

  it("does not overwrite a local edit that is still waiting to be sent", async () => {
    const n = await saveNote({ text: "v1", blockId: "b", conceptId: "c", source: "line" });
    await markSynced(n.id, "srv-2");
    await updateNote(n.id, "v2 edited offline");
    await addFromServer({ serverId: "srv-2", text: "v1", blockId: "b", conceptId: "c", source: "line", createdAt: 5 });
    expect((await listNotes())[0].text).toBe("v2 edited offline");
  });
});
