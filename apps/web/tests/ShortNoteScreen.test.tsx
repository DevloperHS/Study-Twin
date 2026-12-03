import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { S } from "@/src/lib/api";

const m = vi.hoisted(() => ({ shortNote: vi.fn(), shortNoteMarkdown: vi.fn(), addNote: vi.fn() }));
vi.mock("@/src/lib/api", async (orig) => {
  const real = await orig<typeof import("@/src/lib/api")>();
  return { ...real, api: m };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/timer/note/s1" }));

import { ShortNoteScreen } from "@/components/app/ShortNoteScreen";

const digest = (over: Partial<S["ShortNote"]> = {}): S["ShortNote"] => ({
  session_id: "s1", minutes: 5, studied: [], explained: [], doubts: [], struggled_questions: [], weak_concepts: [], due_next: [], ...over,
});

describe("Your short note: Add note", () => {
  beforeEach(() => {
    m.shortNote.mockReset().mockResolvedValue(digest());
    m.addNote.mockReset();
  });

  it("saves a note of the student's own words into this session, then shows the refreshed note", async () => {
    render(<ShortNoteScreen sessionId="s1" />);
    await screen.findByText("No doubts marked.");
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    const box = await screen.findByLabelText("Your note");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled(); // nothing typed yet
    fireEvent.change(box, { target: { value: "  Remember: force is a vector  " } });
    m.addNote.mockResolvedValueOnce({ id: "n1" });
    m.shortNote.mockResolvedValue(digest({ explained: [{ note_id: "n1", text: "Remember: force is a vector", kind: "explanation", ai_generated: false, saved: true, concept_title: null }] }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Added to your short note.")).toBeInTheDocument();
    expect(m.addNote).toHaveBeenCalledWith({ text: "Remember: force is a vector", kind: "explanation", source: "manual", session_id: "s1" });
    await waitFor(() => expect(screen.getByText("Remember: force is a vector")).toBeInTheDocument());
  });

  it("can be saved as a doubt, and a failure keeps what was typed so it can be tried again", async () => {
    render(<ShortNoteScreen sessionId="s1" />);
    await screen.findByText("No doubts marked.");
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    fireEvent.click(await screen.findByRole("button", { name: "Doubt" }));
    const box = screen.getByLabelText("What are you unsure about?");
    fireEvent.change(box, { target: { value: "Why does the torque vanish?" } });
    m.addNote.mockRejectedValueOnce(new (await import("@/src/lib/api")).ApiError(500, "server_error", "The server had a problem."));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The server had a problem.")).toBeInTheDocument();
    expect(box).toHaveValue("Why does the torque vanish?");
    m.addNote.mockResolvedValueOnce({ id: "n2" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Added to your short note.");
    expect(m.addNote).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "doubt", source: "manual", session_id: "s1" }));
  });
});
