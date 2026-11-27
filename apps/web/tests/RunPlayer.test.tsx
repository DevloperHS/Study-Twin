import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RunPlayer } from "@/components/app/RunPlayer";
import type { Run } from "@/src/lib/assess";

const mocks = vi.hoisted(() => ({ run: vi.fn(), answer: vi.fn(), skipQuestion: vi.fn() }));
vi.mock("@/src/lib/api", async (orig) => ({ ...(await orig<typeof import("@/src/lib/api")>()), api: mocks }));

const question = { id: "q1", kind: "mcq", concept_id: "c1", concept_name: "Chain rule", stem: "Which is the outer function?", options: [{ id: "a", text: "Alpha" }, { id: "b", text: "Beta" }], numeric: null };
const open = { id: "r1", kind: "topic_test", status: "in_progress", chapter_id: null, concepts: [], progress: { done: 0, total: 2 }, next_question: question, question_frequency: "after_few_lines", notes: [], skipped_concepts: [], next_topic_open: true, walk: null, summary: null } as unknown as Run;
const finished = { ...open, status: "finished", next_question: null, progress: { done: 2, total: 2 } } as unknown as Run;

beforeEach(() => {
  mocks.run.mockReset().mockResolvedValue(open);
  mocks.answer.mockReset().mockResolvedValue({ band: "passed", finished: false, progress: { done: 1, total: 2 } });
  mocks.skipQuestion.mockReset().mockResolvedValue({});
});

describe("RunPlayer", () => {
  it("shows the question and keeps Submit off until an option and a confidence are chosen", async () => {
    render(<RunPlayer kind="topic_test" runId="r1" summary={() => <p>done</p>} />);
    expect(await screen.findByText("Question 1 of 2")).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Submit answer" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Alpha"));
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Guessing"));
    expect(submit).toBeEnabled();
  });

  it("sends the answer with its confidence to the run's own route and shows the band", async () => {
    render(<RunPlayer kind="topic_test" runId="r1" summary={() => <p>done</p>} />);
    await screen.findByText("Question 1 of 2");
    fireEvent.click(screen.getByLabelText("Alpha"));
    fireEvent.click(screen.getByLabelText("Certain"));
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByTestId("answer-result")).toHaveTextContent("Passed");
    expect(mocks.answer).toHaveBeenCalledWith("topic_test", "r1", expect.objectContaining({ question_id: "q1", selected: ["a"], confidence: "certain" }));
    expect(screen.getByRole("button", { name: "Next question" })).toBeInTheDocument();
  });

  it("a finished run shows the summary instead of a question", async () => {
    mocks.run.mockResolvedValue(finished);
    render(<RunPlayer kind="topic_test" runId="r1" summary={() => <p>the summary</p>} />);
    expect(await screen.findByText("the summary")).toBeInTheDocument();
    expect(screen.queryByTestId("question")).toBeNull();
  });

  it("only a diagnostic offers Skip, and skipping asks the run again", async () => {
    const { unmount } = render(<RunPlayer kind="topic_test" runId="r1" summary={() => null} />);
    await screen.findByText("Question 1 of 2");
    expect(screen.queryByRole("button", { name: "Skip this question" })).toBeNull();
    unmount();
    render(<RunPlayer kind="diagnostic" runId="r1" skippable summary={() => null} />);
    await screen.findByText("Question 1 of 2");
    fireEvent.click(screen.getByRole("button", { name: "Skip this question" }));
    await waitFor(() => expect(mocks.skipQuestion).toHaveBeenCalledWith("r1", "q1"));
    await waitFor(() => expect(mocks.run).toHaveBeenCalledTimes(3));
  });
});
