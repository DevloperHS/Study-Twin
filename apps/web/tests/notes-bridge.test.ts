import { describe, expect, it, vi } from "vitest";
import { attachNotesBridge, toNotesEvents } from "@/src/behaviour/notes-bridge";

const msg = (events: unknown, book = "three-d-geometry") => ({ source: "studytwin-notes", book, events });

describe("toNotesEvents", () => {
  it("turns a book message into notes_activity events", () => {
    const out = toNotesEvents(msg([{ page: 5, action: "slider_moved", count: 3 }, { page: 5, action: "page_viewed", count: 42 }]));
    expect(out).toEqual([
      { type: "notes_activity", details: { book: "three-d-geometry", page: 5, action: "slider_moved", count: 3 } },
      { type: "notes_activity", details: { book: "three-d-geometry", page: 5, action: "page_viewed", count: 42 } },
    ]);
  });

  it("ignores anything that is not from a notes book", () => {
    expect(toNotesEvents({ source: "other", book: "x", events: [] })).toEqual([]);
    expect(toNotesEvents("hello")).toEqual([]);
    expect(toNotesEvents(null)).toEqual([]);
  });

  it("drops unknown actions, bad pages, bad counts and bad book names; sends no extra keys", () => {
    const out = toNotesEvents(
      msg([
        { page: 1, action: "typed", count: 1 },
        { page: 0, action: "tapped", count: 1 },
        { page: 2, action: "tapped", count: 0 },
        { page: 2, action: "tapped", count: "3" },
        { page: 2, action: "tapped", count: 2, x: 10, y: 20, text: "secret" },
      ]),
    );
    expect(out).toEqual([{ type: "notes_activity", details: { book: "three-d-geometry", page: 2, action: "tapped", count: 2 } }]);
    expect(toNotesEvents(msg([{ page: 1, action: "tapped", count: 1 }], "Not A Book!"))).toEqual([]);
  });

  it("clamps counts to what the server accepts", () => {
    const out = toNotesEvents(
      msg([
        { page: 1, action: "page_viewed", count: 99999 },
        { page: 1, action: "tapped", count: 999999 },
      ]),
    );
    expect(out.map((e) => e.details?.count)).toEqual([1800, 100000]);
  });
});

describe("attachNotesBridge", () => {
  const frame = {} as Window;
  const fire = (target: EventTarget, data: unknown, origin: string, source: unknown) =>
    target.dispatchEvent(Object.assign(new Event("message"), { data, origin, source }));

  it("sends events for messages from the book frame on the same origin", () => {
    const target = new EventTarget();
    const send = vi.fn();
    const detach = attachNotesBridge(target as unknown as Window, () => frame, "http://app", send, "c1");
    fire(target, msg([{ page: 1, action: "tapped", count: 2 }]), "http://app", frame);
    expect(send).toHaveBeenCalledWith({ type: "notes_activity", concept_id: "c1", details: { book: "three-d-geometry", page: 1, action: "tapped", count: 2 } });
    detach();
    fire(target, msg([{ page: 1, action: "tapped", count: 2 }]), "http://app", frame);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("ignores another origin and another window", () => {
    const target = new EventTarget();
    const send = vi.fn();
    attachNotesBridge(target as unknown as Window, () => frame, "http://app", send);
    fire(target, msg([{ page: 1, action: "tapped", count: 2 }]), "http://evil", frame);
    fire(target, msg([{ page: 1, action: "tapped", count: 2 }]), "http://app", {});
    expect(send).not.toHaveBeenCalled();
  });
});
