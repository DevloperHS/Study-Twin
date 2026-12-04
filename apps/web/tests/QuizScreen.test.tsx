import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuizRoute, QuizScreen } from "@/components/app/QuizScreen";
import { quizBank } from "@/src/data/quiz";
import type { Question } from "@/src/data/quiz/types";
import { api, type S } from "@/src/lib/api";

const bank: Question[] = [
  {
    id: "a",
    concept: "one",
    tier: "normal",
    stem: "What is $1+1$?",
    figure: '<svg viewBox="0 0 10 10"><line x1="0" y1="0" x2="10" y2="10" stroke="#000"/></svg>',
    options: ["2", "3", "4", "5"],
    answer: 0,
    explanation: "Add them to get 2.",
    noteRef: "x",
    page: 1,
    conceptId: "c",
  },
  {
    id: "b",
    concept: "two",
    tier: "harder",
    stem: "What is $2+2$?",
    options: ["3", "4", "5", "6"],
    answer: 1,
    explanation: "Add them to get 4.",
    noteRef: "x",
    page: 1,
    conceptId: "c",
  },
];

describe("QuizScreen", () => {
  it("shows the not ready state for an empty bank", () => {
    render(<QuizScreen slug="x" title="Test" bank={[]} />);
    expect(screen.getByText("Quiz not ready yet")).toBeInTheDocument();
  });

  it("after the last question goes on to the short note of the study session it follows", () => {
    const send = vi.fn().mockResolvedValue({});
    render(<QuizScreen slug="x" title="Test" bank={bank} send={send} sessionId="31fb0c02-faeb-4872-93b1-e5e9a1b1e144" />);
    fireEvent.click(screen.getByRole("button", { name: /2/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    fireEvent.click(screen.getByRole("button", { name: /4/ }));
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    expect(screen.getByRole("link", { name: "See your short note" })).toHaveAttribute("href", "/timer/note/31fb0c02-faeb-4872-93b1-e5e9a1b1e144");
    expect(screen.queryByRole("link", { name: "Back to chapters" })).toBeNull();
  });

  it("without a study session the score screen still goes back to the chapters", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} send={vi.fn().mockResolvedValue({})} />);
    fireEvent.click(screen.getByRole("button", { name: /2/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    fireEvent.click(screen.getByRole("button", { name: /4/ }));
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    expect(screen.getByRole("link", { name: "Back to chapters" })).toBeInTheDocument();
  });

  it("confirms the study time was saved on the first question", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} studied="completed" />);
    expect(screen.getByText("Time is up. Your study time was saved.")).toBeInTheDocument();
  });

  it("says what really happened to the study time, and nothing when it is unknown", () => {
    const { rerender } = render(<QuizScreen slug="x" title="Test" bank={bank} studied="unsaved" />);
    expect(screen.getByText("You studied without saving the time.")).toBeInTheDocument();
    rerender(<QuizScreen slug="x" title="Test" bank={bank} studied="failed" />);
    expect(screen.getByText("Your study time could not be saved this time.")).toBeInTheDocument();
    rerender(<QuizScreen slug="x" title="Test" bank={bank} studied="early" />);
    expect(screen.getByText("You finished early. Your study time so far was saved.")).toBeInTheDocument();
    rerender(<QuizScreen slug="x" title="Test" bank={bank} />);
    expect(screen.queryByText(/study time/)).toBeNull();
  });

  it("the quiz route reads the outcome from ?time=", async () => {
    vi.spyOn(api, "behaviourProfile").mockRejectedValue(new Error("offline"));
    vi.spyOn(api, "behaviourFlags").mockRejectedValue(new Error("offline"));
    window.history.replaceState(null, "", "/study/x/quiz?time=early");
    render(<QuizRoute slug="newtons-laws-of-motion" title="Test" />);
    expect(await screen.findByText("You finished early. Your study time so far was saved.")).toBeInTheDocument();
    window.history.replaceState(null, "", "/");
  });

  it("shows the reason under a question, and the summary on the first one", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} reasons={{ a: "From page 1, which you opened for 40 s." }} summary="Questions from page 1, which you opened, come first." />);
    expect(screen.getByText("From page 1, which you opened for 40 s.")).toBeInTheDocument();
    expect(screen.getByText("Questions from page 1, which you opened, come first.")).toBeInTheDocument();
  });

  it("shows no reason line when the quiz is not tailored", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} />);
    expect(screen.queryByText(/which you opened|come first|last time/)).toBeNull();
  });

  it("a right pick lifts, a wrong pick nudges", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} />);
    const b = screen.getAllByRole("button").find((x) => x.textContent?.trim().startsWith("B"))!;
    fireEvent.click(b);
    expect(b.className).toContain("motion-nudge");
    expect(screen.getAllByRole("button").find((x) => x.textContent?.trim().startsWith("A"))!.className).not.toContain("motion-pop");
  });

  it("marks a right answer, shows the explanation and the score at the end", () => {
    const { container } = render(<QuizScreen slug="x" title="Test" bank={bank} />);
    expect(screen.getByText(/Question 1 of 2/)).toBeInTheDocument();
    expect(container.querySelector("svg line")).not.toBeNull();
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent?.trim().startsWith("A"))!);
    expect(screen.getByText("Correct")).toBeInTheDocument();
    expect(screen.getByText(/Add them to get 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent?.trim().startsWith("A"))!);
    expect(screen.getByText(/Not correct. The answer is B./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    expect(screen.getByRole("status")).toHaveTextContent("1 / 2");
    expect(screen.getByText("Harder")).toBeInTheDocument();
  });

  it("locks the answer after the first pick", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} />);
    fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent?.trim().startsWith("B"))!);
    expect(screen.getAllByRole("button").find((b) => b.textContent?.trim().startsWith("A"))!).toBeDisabled();
  });

  const pick = (letter: string) => fireEvent.click(screen.getAllByRole("button").find((b) => b.textContent?.trim().startsWith(letter))!);

  it("sends one run with timing when the quiz ends, and nothing about the options or the text", async () => {
    const send = vi.fn().mockResolvedValue({});
    render(<QuizScreen slug="electrostatics" title="Test" bank={bank} send={send} />);
    pick("A");
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    pick("A");
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    expect(send).toHaveBeenCalledTimes(1);
    const body = send.mock.calls[0][0];
    expect(body).toMatchObject({ chapter_id: "electrostatics", served: 2, finished: true });
    expect(body.answers.map((a: { question_id: string; correct: boolean }) => [a.question_id, a.correct])).toEqual([["a", true], ["b", false]]);
    expect(Object.keys(body.answers[0]).sort()).toEqual(["answer_ms", "correct", "question_id", "review_ms", "tier"]);
  });

  it("sends what was answered when the student leaves part way, once", () => {
    const send = vi.fn().mockResolvedValue({});
    const { unmount } = render(<QuizScreen slug="electrostatics" title="Test" bank={bank} send={send} />);
    pick("A");
    unmount();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ served: 2, finished: false });
    expect(send.mock.calls[0][0].answers).toHaveLength(1);
  });

  it("sends nothing when no question was answered", () => {
    const send = vi.fn().mockResolvedValue({});
    const { unmount } = render(<QuizScreen slug="electrostatics" title="Test" bank={bank} send={send} />);
    unmount();
    expect(send).not.toHaveBeenCalled();
  });

  it("a failed send never breaks the quiz", () => {
    const send = vi.fn().mockRejectedValue(new Error("offline"));
    render(<QuizScreen slug="electrostatics" title="Test" bank={bank} send={send} />);
    pick("A");
    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    pick("B");
    fireEvent.click(screen.getByRole("button", { name: "See score" }));
    expect(screen.getByRole("status")).toHaveTextContent("2 / 2");
  });

  it("has no confidence picker: the screen asks only for the answer", () => {
    render(<QuizScreen slug="x" title="Test" bank={bank} />);
    expect(screen.queryByText(/guessing|fairly sure|certain|how sure/i)).toBeNull();
  });
});

describe("QuizRoute: tailored quiz", () => {
  afterEach(() => vi.restoreAllMocks());
  const flags: S["FlagsOut"] = {
    chapter_id: "electrostatics",
    baseline: { page_seconds_median: null, answer_ms_median: null, pages_observed: 0, answers_observed: 0 },
    flags: {
      unseen_pages: { on: true, items: [4, 5, 6], facts: {}, basis: "floor" },
      skimmed: { on: false, items: [], facts: {}, basis: "floor" },
      lingered: { on: false, items: [], facts: {}, basis: "floor" },
      guess_prone: { on: false, items: [], facts: {}, basis: "floor" },
      fast_and_wrong: { on: false, items: [], facts: {}, basis: "floor" },
    },
  };
  const profile: S["BehaviourProfile"] = {
    chapter_id: "electrostatics",
    pages_total: 6,
    pages_seen: [2, 3],
    notes_seconds: 70,
    pages: [
      { page: 2, seconds: 40, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0 },
      { page: 3, seconds: 30, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0 },
    ],
    quiz: { answered: 0, correct: 0, runs_finished: 0, median_answer_ms: null, median_review_ms: null, by_tier: [] },
    questions: [],
    evidence: { notes_events: 2, quiz_answers: 0, quiz_finishes: 0 },
  };

  it("serves the tailored quiz with its summary and a reason", async () => {
    vi.spyOn(api, "behaviourProfile").mockResolvedValue(profile);
    vi.spyOn(api, "behaviourFlags").mockResolvedValue(flags);
    render(<QuizRoute slug="electrostatics" title="Electrostatics" />);
    expect(await screen.findByText(/which you opened, come first/)).toBeInTheDocument();
    expect(screen.getByText(/^From page [23], which you opened for \d+ s\.$/)).toBeInTheDocument();
    expect(screen.getByText(/^Question 1 of \d+/).textContent).toMatch(/Question 1 of (?!50)\d+/); // fewer than the whole bank
  });

  it("serves the whole fixed bank when the student has opened nothing", async () => {
    vi.spyOn(api, "behaviourProfile").mockResolvedValue({ ...profile, pages_seen: [], pages: [] });
    vi.spyOn(api, "behaviourFlags").mockResolvedValue(flags);
    render(<QuizRoute slug="electrostatics" title="Electrostatics" />);
    expect(await screen.findByText(`Question 1 of ${quizBank("electrostatics").length} · Normal`)).toBeInTheDocument();
    expect(screen.queryByText(/come first/)).toBeNull();
  });

  it("falls back to the fixed bank when the server fails", async () => {
    vi.spyOn(api, "behaviourProfile").mockRejectedValue(new Error("boom"));
    vi.spyOn(api, "behaviourFlags").mockResolvedValue(flags);
    render(<QuizRoute slug="electrostatics" title="Electrostatics" />);
    expect(await screen.findByText(`Question 1 of ${quizBank("electrostatics").length} · Normal`)).toBeInTheDocument();
  });
});
