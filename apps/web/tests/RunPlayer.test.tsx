import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { S } from "@/src/lib/api";

const m = vi.hoisted(() => ({ run: vi.fn(), answer: vi.fn(), skip: vi.fn(), finish: vi.fn() }));
vi.mock("@/src/lib/api", async (orig) => ({ ...(await orig<typeof import("@/src/lib/api")>()), api: m }));

import { RunPlayer } from "@/components/app/RunPlayer";
import { testResult } from "@/components/app/RunResults";

const q = (id: string, position: number, extra: Partial<S["QuestionOut"]> = {}): S["QuestionOut"] => ({
  id,
  concept_id: "c1",
  concept_name: "Chain rule",
  kind: "mcq",
  stem: `Question ${id}: what is $2x$?`,
  options: [
    { id: "a", text: "One" },
    { id: "b", text: "Two" },
  ],
  position,
  numeric: null,
  ...extra,
});
const run = (over: Partial<S["RunOut"]>): S["RunOut"] => ({
  id: "r1",
  kind: "topic_test",
  status: "in_progress",
  chapter_id: null,
  concepts: [{ id: "c1", name: "Chain rule" }],
  progress: { done: 0, total: 2 },
  next_question: q("q1", 0),
  question_frequency: "after_each_topic",
  notes: [],
  skipped_concepts: [],
  next_topic_open: false,
  summary: null,
  walk: null,
  ...over,
});
const finished = run({
  status: "finished",
  next_question: null,
  progress: { done: 2, total: 2 },
  next_topic_open: true,
  summary: {
    kind: "topic_test",
    text: "Test finished: 0 of 1 topic passed.",
    concepts: [{ concept_id: "c1", name: "Chain rule", passed: false, state: "shaky", carried_forward: true, evidence_note: "1 wrong of 2", text: "On Chain rule not every question passed." }],
    carried_forward: [{ concept_id: "c1", name: "Chain rule", text: "It comes along with you." }],
    next_topic_open: true,
    next_topic: { concept_id: "c2", name: "Product rule" },
  },
});

beforeEach(() => Object.values(m).forEach((f) => f.mockReset()));

const submit = () => screen.getByRole("button", { name: "Submit answer" });

describe("RunPlayer", () => {
  it("sends the chosen option and confidence, shows the API's band, then plays to the API's summary", async () => {
    m.run.mockResolvedValueOnce(run({})).mockResolvedValueOnce(run({ progress: { done: 1, total: 2 }, next_question: q("q2", 1) }));
    m.answer
      .mockResolvedValueOnce({ passed: true, band: "passed", finished: false, progress: { done: 1, total: 2 } })
      .mockResolvedValueOnce({ passed: false, band: "not_yet", finished: true, progress: { done: 2, total: 2 } });
    m.finish.mockResolvedValueOnce(finished);
    render(<RunPlayer kind="topic_test" runId="r1" title="Topic test" back="/learn" finished={(r) => testResult(r, "/learn/chapter/ch1")} />);

    expect(await screen.findByText(/Question q1/)).toBeInTheDocument();
    expect(screen.getByText("Question 1 of 2 · Chain rule")).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Two" }));
    expect(submit()).toBeDisabled(); // confidence still missing
    fireEvent.click(screen.getByRole("radio", { name: "Certain" }));
    fireEvent.click(submit());

    expect(await screen.findByText("Passed")).toBeInTheDocument();
    expect(m.answer).toHaveBeenCalledWith("topic_test", "r1", expect.objectContaining({ question_id: "q1", selected: ["b"], confidence: "certain" }));
    expect(m.answer.mock.calls[0][2].response_ms).toBeGreaterThanOrEqual(0);

    fireEvent.click(screen.getByRole("button", { name: "Next question" }));
    expect(await screen.findByText(/Question q2/)).toBeInTheDocument();
    expect(m.run).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("radio", { name: "One" }));
    fireEvent.click(screen.getByRole("radio", { name: "Guessing" }));
    fireEvent.click(submit());
    expect(await screen.findByText("Not yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "See your result" }));
    expect(await screen.findByText("Test finished: 0 of 1 topic passed.")).toBeInTheDocument();
    expect(m.finish).toHaveBeenCalledWith("topic_test", "r1");
    expect(screen.getByRole("link", { name: "Next topic: Product rule" })).toHaveAttribute("href", "/learn/concept/c2");
    expect(screen.getByRole("link", { name: "See what to work on" })).toHaveAttribute("href", "/progress/concept/c1");
  });

  it("a multi-answer question offers None of these, which sends an empty selection", async () => {
    m.run.mockResolvedValueOnce(run({ next_question: q("q1", 0, { kind: "msq" }) }));
    m.answer.mockResolvedValueOnce({ passed: true, band: "passed", finished: false, progress: { done: 1, total: 2 } });
    render(<RunPlayer kind="topic_test" runId="r1" title="T" back="/" finished={() => ({ body: null })} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "One" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "None of these" }));
    expect(screen.getByRole("checkbox", { name: "One" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Fairly sure" }));
    fireEvent.click(submit());
    await waitFor(() => expect(m.answer).toHaveBeenCalled());
    expect(m.answer.mock.calls[0][2].selected).toEqual([]);
  });

  it("a question that needs a number sends it with the unit", async () => {
    m.run.mockResolvedValueOnce(run({ next_question: q("q1", 0, { numeric: { unit: "m/s" } }) }));
    m.answer.mockResolvedValueOnce({ passed: true, band: "passed", finished: false, progress: { done: 1, total: 2 } });
    render(<RunPlayer kind="topic_test" runId="r1" title="T" back="/" finished={() => ({ body: null })} />);
    fireEvent.click(await screen.findByRole("radio", { name: "One" }));
    fireEvent.click(screen.getByRole("radio", { name: "Certain" }));
    expect(screen.getByRole("textbox", { name: "Unit" })).toHaveValue("m/s");
    expect(submit()).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Your number" }), { target: { value: "4.9" } });
    fireEvent.click(submit());
    await waitFor(() => expect(m.answer).toHaveBeenCalled());
    expect(m.answer.mock.calls[0][2].numeric).toEqual({ value: "4.9", unit: "m/s" });
  });

  it("a diagnostic can skip a question", async () => {
    m.run
      .mockResolvedValueOnce(run({ kind: "diagnostic" }))
      .mockResolvedValueOnce(run({ kind: "diagnostic", progress: { done: 1, total: 2 }, next_question: q("q2", 1) }));
    m.skip.mockResolvedValueOnce({ finished: false, progress: { done: 1, total: 2 } });
    render(<RunPlayer kind="diagnostic" runId="r1" title="Check" back="/" skippable finished={() => ({ body: null })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Skip this question" }));
    expect(await screen.findByText(/Question q2/)).toBeInTheDocument();
    expect(m.skip).toHaveBeenCalledWith("r1", "q1");
    expect(m.answer).not.toHaveBeenCalled();
  });

  it("shows the API's error and keeps the choice when grading fails", async () => {
    const { ApiError } = await import("@/src/lib/api");
    m.run.mockResolvedValueOnce(run({}));
    m.answer.mockRejectedValueOnce(new ApiError(409, "not_next_question", "That question is not the next one in this quiz."));
    render(<RunPlayer kind="topic_test" runId="r1" title="T" back="/" finished={() => ({ body: null })} />);
    fireEvent.click(await screen.findByRole("radio", { name: "One" }));
    fireEvent.click(screen.getByRole("radio", { name: "Certain" }));
    fireEvent.click(submit());
    expect(await screen.findByText("That question is not the next one in this quiz.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "One" })).toBeChecked();
  });

  it("a finished run shows its summary straight away", async () => {
    m.run.mockResolvedValueOnce(finished);
    render(<RunPlayer kind="topic_test" runId="r1" title="T" back="/" finished={(r) => testResult(r)} />);
    expect(await screen.findByText("Test finished: 0 of 1 topic passed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit answer" })).toBeNull();
  });
});
