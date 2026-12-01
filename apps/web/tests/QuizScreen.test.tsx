import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QuizRoute, QuizScreen } from "@/components/app/QuizScreen";
import type { Question } from "@/src/data/quiz/types";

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
  },
];

describe("QuizScreen", () => {
  it("shows the not ready state for an empty bank", () => {
    render(<QuizScreen slug="x" title="Test" bank={[]} />);
    expect(screen.getByText("Quiz not ready yet")).toBeInTheDocument();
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

  it("the quiz route reads the outcome from ?time=", () => {
    window.history.replaceState(null, "", "/study/x/quiz?time=early");
    render(<QuizRoute slug="newtons-laws-of-motion" title="Test" />);
    expect(screen.getByText("You finished early. Your study time so far was saved.")).toBeInTheDocument();
    window.history.replaceState(null, "", "/");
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
});
