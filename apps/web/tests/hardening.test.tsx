import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { S } from "@/src/lib/api";

const m = vi.hoisted(() => ({
  currentSession: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(),
  pauseSession: vi.fn(),
  resumeSession: vi.fn(),
  explain: vi.fn(),
  addNote: vi.fn(),
  concept: vi.fn(),
  lesson: vi.fn(),
  chapters: vi.fn(),
  notes: vi.fn(),
  deleteNote: vi.fn(),
  editNote: vi.fn(),
  search: vi.fn(),
  subjects: vi.fn(),
  preferences: vi.fn(),
  setSubjects: vi.fn(),
  exportData: vi.fn(),
}));
vi.mock("@/src/lib/api", async (orig) => {
  const real = await orig<typeof import("@/src/lib/api")>();
  return { ...real, api: m, sendEvent: vi.fn() };
});

import SettingsPage from "@/app/settings/page";
import { ExplainSheet } from "@/components/app/ExplainSheet";
import { LessonReader } from "@/components/app/LessonReader";
import { NotesScreen } from "@/components/app/NotesScreen";
import { Studying } from "@/components/app/StudyScreen";
import { TimerScreen } from "@/components/app/TimerScreen";
import { ErrorBox, MainButton } from "@/components/app/ui";
import { ApiError } from "@/src/lib/api";
import { keep, kept } from "@/src/lib/offline";
import { routerPush } from "./setup";

const session = (over: Partial<S["SessionView"]> = {}): S["SessionView"] =>
  ({ id: "s1", status: "active", planned_minutes: 25, remaining_seconds: 1500, active_seconds: 0, goal: null, ...over }) as S["SessionView"];

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("Timer: the End sheet", () => {
  async function openEnd() {
    m.currentSession.mockResolvedValue({ session: session() });
    render(<TimerScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "End" }));
    return screen.getByRole("alertdialog", { name: "End this session?" });
  }

  it("closing it (Keep studying, Escape, tap outside) never ends the session", async () => {
    let sheet = await openEnd();
    fireEvent.click(within(sheet).getByRole("button", { name: "Keep studying" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "End" }));
    sheet = screen.getByRole("alertdialog");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "End" }));
    sheet = screen.getByRole("alertdialog");
    fireEvent.click(sheet.parentElement!); // the dimmed area around the sheet
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    expect(m.endSession).not.toHaveBeenCalled();
    expect(screen.getByRole("timer")).toBeInTheDocument();
  });

  it("“No, I stopped early” ends it as interrupted; “Yes, I finished” as completed and is not styled as destructive", async () => {
    const sheet = await openEnd();
    const yes = within(sheet).getByRole("button", { name: "Yes, I finished" });
    expect(yes.className).toContain("bg-brand");
    expect(yes.className).not.toContain("#b42318");
    m.endSession.mockResolvedValue(session({ status: "interrupted", active_seconds: 300 }));
    fireEvent.click(within(sheet).getByRole("button", { name: "No, I stopped early" }));
    await waitFor(() => expect(m.endSession).toHaveBeenCalledWith("s1", "interrupted"));
    expect(await screen.findByText(/Session ended: 5 minutes/)).toBeInTheDocument();
  });

  it("“Yes, I finished” ends it as completed", async () => {
    const sheet = await openEnd();
    m.endSession.mockResolvedValue(session({ status: "completed", active_seconds: 1500 }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Yes, I finished" }));
    await waitFor(() => expect(m.endSession).toHaveBeenCalledWith("s1", "completed"));
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/timer/note/s1")); // the short note opens by itself
  });

  it("stopping early opens the short note too, and the button is still there if the student comes back", async () => {
    const sheet = await openEnd();
    m.endSession.mockResolvedValue(session({ status: "interrupted" }));
    fireEvent.click(within(sheet).getByRole("button", { name: "No, I stopped early" }));
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith("/timer/note/s1"));
    expect(screen.getByRole("link", { name: "See your short note" })).toHaveAttribute("href", "/timer/note/s1");
  });
});

describe("Study: how the session ends", () => {
  const run = { id: "s1", endAt: Date.now() + 60_000, total: 60 };

  it("Finish now ends it as interrupted and tells the quiz it ended early", async () => {
    m.endSession.mockResolvedValue(session({ status: "interrupted" }));
    const onDone = vi.fn();
    render(<Studying title="Magnetism" src="/notes/magnetism.html" run={run} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Finish now" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("early"));
    expect(m.endSession).toHaveBeenCalledWith("s1", "interrupted");
  });

  it("a failed end is reported as failed, not as saved", async () => {
    m.endSession.mockRejectedValue(new ApiError(0, "offline", "x"));
    const onDone = vi.fn();
    render(<Studying title="Magnetism" src="/notes/magnetism.html" run={run} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Finish now" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith("failed"));
  });

  it("studying without saving needs no server call", async () => {
    const onDone = vi.fn();
    render(<Studying title="Magnetism" src="/notes/magnetism.html" run={{ ...run, id: null }} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Finish now" }));
    expect(onDone).toHaveBeenCalledWith("unsaved");
    expect(m.endSession).not.toHaveBeenCalled();
  });

  it("leaving mid-session ends the server session as interrupted", async () => {
    m.endSession.mockResolvedValue(session({ status: "interrupted" }));
    const { unmount } = render(<Studying title="Magnetism" src="/notes/magnetism.html" run={run} onDone={vi.fn()} />);
    unmount();
    await waitFor(() => expect(m.endSession).toHaveBeenCalledWith("s1", "interrupted"));
  });
});

describe("Explain sheet: Save to note", () => {
  const pick = { blockId: "b1", kind: "word" as const, start: 0, end: 5, text: "slope" };
  beforeEach(() => {
    m.explain.mockResolvedValue({ text: "The slope is the steepness.", label: "AI explanation", fallback: false, reason: null, has_numbers: false, source_block_ids: [] });
  });

  it("after a failed save the button can be pressed again, and a success locks it", async () => {
    render(<ExplainSheet pick={pick} conceptId="c1" blockText={() => ""} onClose={vi.fn()} />);
    await screen.findByText("The slope is the steepness.");
    m.addNote.mockRejectedValueOnce(new ApiError(500, "server_error", "The server had a problem."));
    fireEvent.click(screen.getByRole("button", { name: "Save to note" }));
    expect(await screen.findByText(/The server had a problem\. You can try again\./)).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: "Save to note" });
    expect(btn).toBeEnabled();
    m.addNote.mockResolvedValueOnce({ id: "n1" });
    fireEvent.click(btn);
    expect(await screen.findByText("Saved to your notes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save to note" })).toBeDisabled();
    expect(m.addNote).toHaveBeenCalledTimes(2);
  });

  it("“Plain explanation” goes back to the first mode", async () => {
    render(<ExplainSheet pick={pick} conceptId="c1" blockText={() => ""} onClose={vi.fn()} />);
    await screen.findByText("The slope is the steepness.");
    fireEvent.click(screen.getByRole("button", { name: "Simpler" }));
    await waitFor(() => expect(m.explain).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "simpler" })));
    await screen.findByText("The slope is the steepness.");
    fireEvent.click(screen.getByRole("button", { name: "Plain explanation" }));
    await waitFor(() => expect(m.explain).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "explain" })));
    expect(screen.getByRole("button", { name: "Plain explanation" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Errors students see", () => {
  const err = new ApiError(401, "token_rejected", "Study Twin could not sign you in just now.", "GET /api/v1/consent → 401", "Set SUPABASE_JWT_SECRET in .env");

  it("production builds hide the developer detail and the request", () => {
    vi.stubEnv("NODE_ENV", "production");
    render(<ErrorBox error={err} />);
    expect(screen.getByText("Cannot sign you in")).toBeInTheDocument();
    expect(screen.getByText("Study Twin could not sign you in just now.")).toBeInTheDocument();
    expect(screen.queryByText(/SUPABASE_JWT_SECRET/)).toBeNull();
    expect(screen.queryByText(/GET \/api\/v1/)).toBeNull();
    expect(screen.queryByText("Developer details")).toBeNull();
  });

  it("development builds keep it, closed, under Developer details", () => {
    vi.stubEnv("NODE_ENV", "development");
    render(<ErrorBox error={err} />);
    expect(screen.getByText("The API rejected the sign-in")).toBeInTheDocument();
    const details = screen.getByText("Developer details").closest("details")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText(/SUPABASE_JWT_SECRET/)).toBeInTheDocument();
    expect(within(details).getByText("GET /api/v1/consent → 401")).toBeInTheDocument();
  });
});

describe("MainButton as a link", () => {
  it("can be disabled: no href, announced as disabled", () => {
    render(
      <MainButton href="/home" disabled>
        Go
      </MainButton>,
    );
    const el = screen.getByRole("link", { name: "Go" });
    expect(el).not.toHaveAttribute("href");
    expect(el).toHaveAttribute("aria-disabled", "true");
  });
});

describe("Lesson words from the keyboard", () => {
  it("each block has one Tab stop; arrows move word by word; Enter selects like a tap", async () => {
    m.concept.mockResolvedValue({ reviewed_by_person: false, id: "c1", chapter_id: "ch1", name: "Slope", difficulty: 1, sources: [], prerequisites: [] });
    m.lesson.mockResolvedValue({ reviewed_by_person: false, concept_id: "c1", blocks: [{ id: "b1", position: 1, kind: "text", body: "A steep slope.", formula_terms: [] }] });
    m.currentSession.mockResolvedValue({ session: null });
    render(<LessonReader conceptId="c1" />);
    const first = await screen.findByText("A");
    expect(first).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("steep")).toHaveAttribute("tabindex", "-1");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByText("steep"));
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(screen.getByRole("group", { name: "What to explain" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "This word" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "What to explain" })).toBeNull();
  });
});

describe("Notes", () => {
  const note = (id: string, text = "old"): S["NoteOut"] =>
    ({ id, text: "word", note: text, kind: "explanation", concept_id: null, source_block_id: null, chapter_id: null, created_at: "", updated_at: "" }) as unknown as S["NoteOut"];
  beforeEach(() => {
    localStorage.setItem("studytwin.subject", "Maths");
    m.chapters.mockResolvedValue({ subject: "maths", chapters: [] });
  });

  it("a failed delete shows the reason in the sheet (no alert) and keeps the note", async () => {
    m.notes.mockResolvedValue({ notes: [note("n1")] });
    m.deleteNote.mockRejectedValue(new ApiError(500, "server_error", "The server had a problem."));
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    render(<NotesScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
    const sheet = screen.getByRole("alertdialog");
    expect(await within(sheet).findByText("The server had a problem.")).toBeInTheDocument();
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("deleting and editing update the copies kept for offline", async () => {
    m.notes.mockResolvedValue({ notes: [note("n1"), note("n2")] });
    keep("notes.ch9", { notes: [note("n1"), note("n2")] });
    m.deleteNote.mockResolvedValue(undefined);
    render(<NotesScreen />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Delete" }))[0]);
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
    await waitFor(() => expect(kept<S["NoteList"]>("notes.all")!.value.notes.map((n) => n.id)).toEqual(["n2"]));
    expect(kept<S["NoteList"]>("notes.ch9")!.value.notes.map((n) => n.id)).toEqual(["n2"]);

    m.editNote.mockResolvedValue(note("n2", "new text"));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(kept<S["NoteList"]>("notes.ch9")!.value.notes[0].note).toBe("new text"));
    expect(kept<S["NoteList"]>("notes.all")!.value.notes[0].note).toBe("new text");
  });

  it("changing the type filter searches again while results are showing", async () => {
    m.notes.mockResolvedValue({ notes: [] });
    m.search.mockResolvedValue({ results: [], notice: null });
    render(<NotesScreen />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "slope" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByText("Nothing found");
    fireEvent.click(screen.getByRole("button", { name: "Mistakes" }));
    await waitFor(() => expect(m.search).toHaveBeenLastCalledWith(expect.objectContaining({ q: "slope", type: "mistake" })));
    expect(m.search).toHaveBeenCalledTimes(2);
  });
});

describe("Settings", () => {
  beforeEach(() => {
    m.subjects.mockResolvedValue({ subjects: ["Maths"] });
    m.preferences.mockResolvedValue({ question_frequency: "after_each_topic", off_until: null });
  });

  it("links to Your Learning Style, next to the download and delete buttons", async () => {
    render(<SettingsPage />);
    expect(await screen.findByRole("link", { name: /Your Learning Style/ })).toHaveAttribute("href", "/settings/learning-style");
  });

  it("the export file's URL is revoked later, not right after the click", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    m.exportData.mockResolvedValue({ a: 1 });
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download my data" }));
    await screen.findByText("Your data was downloaded.", { selector: "p:not(.sr-only)" });
    expect(click).toHaveBeenCalled();
    expect(revoke).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(revoke).toHaveBeenCalledWith("blob:x");
    click.mockRestore();
  });

  it("quick subject changes are sent one at a time and the last one wins", async () => {
    const answers: ((v: { subjects: string[] }) => void)[] = [];
    m.setSubjects.mockImplementation(() => new Promise((r) => answers.push(r)));
    render(<SettingsPage />);
    fireEvent.click(await screen.findByRole("radio", { name: "Physics" }));
    fireEvent.click(screen.getByRole("radio", { name: "Chemistry" }));
    await waitFor(() => expect(m.setSubjects).toHaveBeenCalledTimes(1)); // the second waits for the first
    await act(async () => answers[0]({ subjects: ["Physics"] }));
    await waitFor(() => expect(m.setSubjects).toHaveBeenCalledTimes(2));
    expect(m.setSubjects).toHaveBeenLastCalledWith(["Chemistry"]);
    await act(async () => answers[1]({ subjects: ["Chemistry"] }));
    await waitFor(() => expect(screen.getByRole("radio", { name: "Chemistry" })).toHaveAttribute("aria-checked", "true"));
    expect(localStorage.getItem("studytwin.subject")).toBe("Chemistry");
  });
});

describe("Explain sheet: Mark as doubt", () => {
  const pick = { blockId: "b1", kind: "line" as const, start: 0, end: 20, text: "F = k q1 q2 / r^2" };
  beforeEach(() => {
    m.explain.mockResolvedValue({ text: "x", label: "AI explanation", fallback: false, reason: null, has_numbers: false, source_block_ids: [] });
    m.addNote.mockReset();
  });

  it("saves the chosen line as an open doubt with how it was chosen, once", async () => {
    render(<ExplainSheet pick={pick} source="pencil" conceptId="c1" blockText={() => ""} onClose={vi.fn()} />);
    await screen.findByText("x");
    m.addNote.mockResolvedValueOnce({ id: "n1" });
    fireEvent.click(screen.getByRole("button", { name: "Mark as doubt" }));
    expect(await screen.findByText(/Marked as a doubt/)).toBeInTheDocument();
    expect(m.addNote).toHaveBeenCalledWith(expect.objectContaining({ kind: "doubt", text: "F = k q1 q2 / r^2", source: "pencil", source_block_id: "b1", concept_id: "c1" }));
    expect(screen.getByRole("button", { name: "Marked as doubt" })).toBeDisabled();
  });

  it("Save to note says the answer is AI generated", async () => {
    render(<ExplainSheet pick={pick} conceptId="c1" blockText={() => ""} onClose={vi.fn()} />);
    await screen.findByText("x");
    m.addNote.mockResolvedValueOnce({ id: "n2" });
    fireEvent.click(screen.getByRole("button", { name: "Save to note" }));
    await screen.findByText("Saved to your notes.");
    expect(m.addNote).toHaveBeenCalledWith(expect.objectContaining({ kind: "explanation", source: "tap", ai_generated: true }));
  });
});
