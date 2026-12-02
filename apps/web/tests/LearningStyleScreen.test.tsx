import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LearningStyleScreen } from "@/components/app/LearningStyleScreen";
import { ApiError, api, type S } from "@/src/lib/api";

const empty = (id: string, total: number): S["BehaviourProfile"] => ({
  chapter_id: id,
  pages_total: total,
  pages_seen: [],
  notes_seconds: 0,
  pages: [],
  quiz: { answered: 0, correct: 0, runs_finished: 0, median_answer_ms: null, median_review_ms: null, by_tier: [] },
  questions: [],
  evidence: { notes_events: 0, quiz_answers: 0, quiz_finishes: 0 },
});
const used: S["BehaviourProfile"] = {
  ...empty("electrostatics", 6),
  pages_seen: [1, 2, 3],
  notes_seconds: 60,
  pages: [
    { page: 1, seconds: 23, taps: 2, slider_moves: 0, rotations: 0, lens_opens: 0 },
    { page: 2, seconds: 20, taps: 0, slider_moves: 0, rotations: 1, lens_opens: 0 },
    { page: 3, seconds: 17, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0 },
  ],
  quiz: { answered: 2, correct: 1, runs_finished: 0, median_answer_ms: 9000, median_review_ms: 3000, by_tier: [] },
  questions: [
    { question_id: "a", tier: "normal", attempts: 1, last_correct: true, last_answer_ms: 9000, last_review_ms: 1000 },
    { question_id: "b", tier: "normal", attempts: 1, last_correct: false, last_answer_ms: 10000, last_review_ms: 1000 },
  ],
  evidence: { notes_events: 4, quiz_answers: 2, quiz_finishes: 0 },
};
const sizes: Record<string, number> = { electrostatics: 6, magnetism: 15, "newtons-laws-of-motion": 4, "solid-state": 13, "three-dimensional-geometry": 22 };

afterEach(() => vi.restoreAllMocks());

describe("LearningStyleScreen", () => {
  it("shows what was recorded per chapter, the usual pace, and what is never recorded", async () => {
    vi.spyOn(api, "behaviourProfile").mockImplementation(async (id: string) => (id === "electrostatics" ? used : empty(id, sizes[id])));
    render(<LearningStyleScreen />);
    expect(await screen.findByRole("heading", { name: "Your Learning Style" })).toBeInTheDocument();
    const card = (await screen.findByRole("heading", { name: "Electrostatics" })).closest("section")!;
    expect(within(card).getByText("3 of 6 pages opened")).toBeInTheDocument();
    expect(within(card).getByText("1 min on the notes")).toBeInTheDocument();
    expect(within(card).getByText("2 answers, 1 right")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Magnetism" })).toBeNull(); // nothing recorded there
    expect(screen.getByText(/about 20 s a page/)).toBeInTheDocument();
    expect(screen.getByText(/never record what you type or select/i)).toBeInTheDocument();
  });

  it("says nothing is recorded yet for a new student", async () => {
    vi.spyOn(api, "behaviourProfile").mockImplementation(async (id: string) => empty(id, sizes[id]));
    render(<LearningStyleScreen />);
    expect(await screen.findByText("Nothing recorded yet")).toBeInTheDocument();
    expect(screen.queryByText(/usual pace/i)).toBeNull();
  });

  it("shows an error when nothing could be loaded, and still works when one chapter fails", async () => {
    const spy = vi.spyOn(api, "behaviourProfile").mockRejectedValue(new ApiError(0, "offline", "No internet"));
    const { unmount } = render(<LearningStyleScreen />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    unmount();
    spy.mockImplementation(async (id: string) => {
      if (id === "magnetism") throw new ApiError(500, "server_error", "boom");
      return id === "electrostatics" ? used : empty(id, sizes[id]);
    });
    render(<LearningStyleScreen />);
    expect(await screen.findByRole("heading", { name: "Electrostatics" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
