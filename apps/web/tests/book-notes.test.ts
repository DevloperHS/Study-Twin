import { beforeEach, describe, expect, it, vi } from "vitest";

const addNote = vi.fn();
const currentSession = vi.fn();
vi.mock("@/src/lib/api", () => ({ api: { addNote: (...a: unknown[]) => addNote(...a), currentSession: () => currentSession() } }));

import { saveBookNote, toBookNotes, toNoteBody } from "@/src/behaviour/book-notes";
import { attachNotesBridge } from "@/src/behaviour/notes-bridge";

const msg = (notes: unknown, book = "electrostatics") => ({ source: "studytwin-notes", book, notes });
const note = (o: object = {}) => ({ id: 1, kind: "add", page: 3, text: "electric dipole", title: "Electrostatics", ...o });

describe("toBookNotes", () => {
  it("accepts a note request from a book", () => {
    expect(toBookNotes(msg([note()]))).toEqual([{ id: 1, kind: "add", page: 3, text: "electric dipole", title: "Electrostatics", secs: 0, formula: false }]);
  });
  it("keeps the seconds of a page note, clamped", () => {
    expect(toBookNotes(msg([note({ kind: "page", id: 0, secs: 99999 })]))[0].secs).toBe(1800);
  });
  it("drops anything that does not fit", () => {
    const bad = [note({ kind: "delete" }), note({ page: 0 }), note({ page: 1000 }), note({ text: "   " }), note({ text: 5 }), note({ id: -1 }), note({ id: 1.5 }), "x", null];
    expect(toBookNotes(msg(bad))).toEqual([]);
    expect(toBookNotes(msg([note()], "Not A Book!"))).toEqual([]);
    expect(toBookNotes({ source: "other", book: "x", notes: [note()] })).toEqual([]);
    expect(toBookNotes({ source: "studytwin-notes", book: "electrostatics" })).toEqual([]);
  });
  it("cuts long text and handles at most five requests", () => {
    const out = toBookNotes(msg(Array.from({ length: 9 }, () => note({ text: "a".repeat(900) }))));
    expect(out).toHaveLength(5);
    expect(out[0].text).toHaveLength(600);
  });
});

describe("toNoteBody", () => {
  it("keeps a Lens question as an open doubt and says where it came from", () => {
    const [n] = toBookNotes(msg([note({ kind: "lens" })]));
    expect(toNoteBody(n, "electrostatics", "s1")).toEqual({ text: "electric dipole", note: "Electrostatics · page 3", kind: "doubt", source: "tap", session_id: "s1" });
  });
  it("keeps a chosen formula as a formula note, and a Lens question on it as a doubt", () => {
    const [f] = toBookNotes(msg([note({ text: "dE=1/(4 pi r^2)", formula: true })]));
    expect(toNoteBody(f, "electrostatics", null)).toMatchObject({ kind: "formula", text: "dE=1/(4 pi r^2)" });
    const [l] = toBookNotes(msg([note({ kind: "lens", formula: true })]));
    expect(toNoteBody(l, "electrostatics", null).kind).toBe("doubt");
  });
  it("keeps a page read for a while as a reading note", () => {
    const [n] = toBookNotes(msg([note({ kind: "page", text: "Electric Dipole", secs: 42 })]));
    expect(toNoteBody(n, "electrostatics", null)).toMatchObject({ kind: "explanation", note: "Electrostatics · page 3 · read for 42 s", session_id: null });
  });
});

describe("saveBookNote", () => {
  beforeEach(() => {
    addNote.mockReset().mockResolvedValue({});
    currentSession.mockReset().mockResolvedValue({ session: { id: "sess-1" } });
    localStorage.clear();
  });
  it("saves into the running study session", async () => {
    const [n] = toBookNotes(msg([note()]));
    expect(await saveBookNote(n, "electrostatics")).toEqual({ ok: true });
    expect(addNote).toHaveBeenCalledWith(expect.objectContaining({ kind: "explanation", session_id: "sess-1", text: "electric dipole" }));
  });
  it("still saves when there is no session or the session lookup fails", async () => {
    currentSession.mockRejectedValue(new Error("offline"));
    const [n] = toBookNotes(msg([note()]));
    expect(await saveBookNote(n, "electrostatics")).toEqual({ ok: true });
    expect(addNote).toHaveBeenCalledWith(expect.objectContaining({ session_id: null }));
  });
  it("keeps the same words on the same page once", async () => {
    const [n] = toBookNotes(msg([note()]));
    await saveBookNote(n, "electrostatics");
    expect(await saveBookNote(n, "electrostatics")).toEqual({ ok: true, dup: true });
    expect(addNote).toHaveBeenCalledTimes(1);
  });
  it("keeps a page reading note once a day, and again the next day", async () => {
    const [n] = toBookNotes(msg([note({ kind: "page", text: "Electric Dipole", secs: 30 })]));
    await saveBookNote(n, "electrostatics", new Date("2026-12-04T10:00:00Z"));
    expect((await saveBookNote(n, "electrostatics", new Date("2026-12-04T20:00:00Z"))).dup).toBe(true);
    expect((await saveBookNote(n, "electrostatics", new Date("2026-12-05T10:00:00Z"))).dup).toBeUndefined();
    expect(addNote).toHaveBeenCalledTimes(2);
  });
  it("reports a failure and does not remember it, so a retry saves", async () => {
    addNote.mockRejectedValueOnce(new Error("500"));
    const [n] = toBookNotes(msg([note()]));
    expect(await saveBookNote(n, "electrostatics")).toEqual({ ok: false });
    expect(await saveBookNote(n, "electrostatics")).toEqual({ ok: true });
  });
});

describe("attachNotesBridge note requests", () => {
  const post = vi.fn();
  const frame = { postMessage: post } as unknown as Window;
  const fire = (t: EventTarget, data: unknown, origin: string, source: unknown) => t.dispatchEvent(Object.assign(new Event("message"), { data, origin, source }));

  it("saves a note from the book frame and tells the book the result", async () => {
    post.mockReset();
    const target = new EventTarget();
    const onNote = vi.fn().mockResolvedValue({ ok: true });
    attachNotesBridge(target as unknown as Window, () => frame, "http://app", vi.fn(), undefined, onNote);
    fire(target, msg([note({ id: 7 })]), "http://app", frame);
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(onNote).toHaveBeenCalledWith(expect.objectContaining({ id: 7, text: "electric dipole" }), "electrostatics");
    expect(post).toHaveBeenCalledWith({ source: "studytwin-app", type: "note-result", id: 7, ok: true, dup: false }, "http://app");
  });
  it("does not reply for an automatic note (id 0)", async () => {
    post.mockReset();
    const target = new EventTarget();
    const onNote = vi.fn().mockResolvedValue({ ok: true });
    attachNotesBridge(target as unknown as Window, () => frame, "http://app", vi.fn(), undefined, onNote);
    fire(target, msg([note({ id: 0, kind: "page" })]), "http://app", frame);
    await vi.waitFor(() => expect(onNote).toHaveBeenCalled());
    await Promise.resolve();
    expect(post).not.toHaveBeenCalled();
  });
  it("ignores note requests from another origin or window", () => {
    const target = new EventTarget();
    const onNote = vi.fn();
    attachNotesBridge(target as unknown as Window, () => frame, "http://app", vi.fn(), undefined, onNote);
    fire(target, msg([note()]), "http://evil", frame);
    fire(target, msg([note()]), "http://app", {});
    expect(onNote).not.toHaveBeenCalled();
  });
});
