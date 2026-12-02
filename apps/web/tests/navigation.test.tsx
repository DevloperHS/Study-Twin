import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { S } from "@/src/lib/api";

const m = vi.hoisted(() => ({
  chapters: vi.fn(),
  openRuns: vi.fn(),
  chapter: vi.fn(),
  graph: vi.fn(),
  concept: vi.fn(),
  lesson: vi.fn(),
  currentSession: vi.fn(),
  learnerConcept: vi.fn(),
  rootCause: vi.fn(),
  chooseRootCause: vi.fn(),
  visualBlock: vi.fn(),
  behaviourCoverage: vi.fn(),
}));
vi.mock("@/src/lib/api", async (orig) => {
  const real = await orig<typeof import("@/src/lib/api")>();
  return { ...real, api: m, sendEvent: vi.fn() };
});

import HomePage from "@/app/home/page";
import { ChapterScreen } from "@/components/app/ChapterScreen";
import { HomeLearn } from "@/components/app/HomeLearn";
import { LearnerConceptScreen } from "@/components/app/LearnerConceptScreen";
import { LessonReader } from "@/components/app/LessonReader";
import { WalkCard } from "@/components/app/WalkCard";
import { ApiError } from "@/src/lib/api";

const hrefOf = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  localStorage.clear();
});

describe("Home", () => {
  it("lists the subject's API chapters and any unfinished quiz", async () => {
    m.chapters.mockResolvedValue({ subject: "maths", reviewed_by_person: true, chapters: [{ id: "ch1", title: "Differentiation", concept_count: 9 }] });
    m.openRuns.mockResolvedValue({ runs: [{ id: "r1", kind: "topic_test", chapter_id: null, progress: { done: 1, total: 3 } }] });
    render(<HomeLearn subjectSlug="maths" />);
    expect(await screen.findByRole("link", { name: /Differentiation/ })).toHaveAttribute("href", "/learn/chapter/ch1");
    expect(await screen.findByRole("link", { name: /Topic test/ })).toHaveAttribute("href", "/learn/run/topic_test/r1");
    expect(m.chapters).toHaveBeenCalledWith("maths");
  });

  it("shows nothing extra when the subject has no API chapters or the API is not reachable", async () => {
    m.chapters.mockRejectedValue(new ApiError(0, "not_configured", "Not connected"));
    m.behaviourCoverage.mockRejectedValue(new ApiError(0, "not_configured", "Not connected"));
    localStorage.setItem("studytwin.subject", "Physics");
    render(<HomePage />);
    await waitFor(() => expect(m.chapters).toHaveBeenCalledWith("physics"));
    // The Physics notes chapters are unchanged and nothing else is linked.
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/study/electrostatics", "/study/magnetism", "/study/newtons-laws-of-motion"]);
    expect(screen.queryByText("Lessons and tests")).toBeNull();
    expect(m.openRuns).not.toHaveBeenCalled();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows how many notes pages were opened on each chapter that has been started", async () => {
    m.chapters.mockResolvedValue({ subject: "physics", reviewed_by_person: true, chapters: [] });
    m.behaviourCoverage.mockResolvedValue({
      chapters: [
        { chapter_id: "electrostatics", pages_total: 6, pages_seen: 3, percent: 50, notes_seconds: 90 },
        { chapter_id: "magnetism", pages_total: 15, pages_seen: 0, percent: 0, notes_seconds: 0 },
      ],
    });
    localStorage.setItem("studytwin.subject", "Physics");
    render(<HomePage />);
    expect(await screen.findByText("3 of 6 pages opened")).toBeInTheDocument();
    const bars = screen.getAllByRole("progressbar");
    expect(bars).toHaveLength(1); // magnetism was never opened, so no bar
    expect(bars[0]).toHaveAttribute("aria-valuenow", "50");
    // The chapter links are unchanged.
    const links = within(screen.getByRole("main")).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/study/electrostatics", "/study/magnetism", "/study/newtons-laws-of-motion"]);
  });
});

const overview: S["ChapterOverview"] = {
  reviewed_by_person: false,
  id: "ch1",
  subject: "maths",
  title: "Differentiation",
  covers: "Covers.",
  why_it_matters: "Matters.",
  leads_to_text: "Leads on.",
  concepts: [{ id: "c1", name: "Slope", difficulty: 1 }],
  prerequisites: [],
  leads_to: [],
};

describe("entry points", () => {
  it("the chapter screen offers the diagnostic", async () => {
    m.chapter.mockResolvedValue(overview);
    m.graph.mockResolvedValue({ chapter_id: "ch1", concepts: [], edges: [] });
    render(<ChapterScreen id="ch1" />);
    expect(await screen.findByRole("link", { name: /Check what you know/ })).toHaveAttribute("href", "/learn/chapter/ch1/check");
  });

  it("the end of a lesson offers the topic test and where the topic stands", async () => {
    m.concept.mockResolvedValue({ reviewed_by_person: false, id: "c1", chapter_id: "ch1", name: "Slope", difficulty: 1, sources: [], prerequisites: [] });
    m.lesson.mockResolvedValue({ reviewed_by_person: false, concept_id: "c1", blocks: [{ id: "b1", position: 1, kind: "text", body: "A slope.", formula_terms: [] }] });
    m.currentSession.mockResolvedValue({ session: null });
    render(<LessonReader conceptId="c1" />);
    await screen.findByText("slope.", { exact: false });
    expect(hrefOf(/Take the topic test/)).toBe("/learn/concept/c1/test");
    expect(hrefOf(/Where this topic stands/)).toBe("/progress/concept/c1");
  });

  it("an interactive block without widget data shows its caption in the lesson", async () => {
    m.concept.mockResolvedValue({ reviewed_by_person: false, id: "c1", chapter_id: "ch1", name: "Slope", difficulty: 1, sources: [], prerequisites: [] });
    m.lesson.mockResolvedValue({ reviewed_by_person: false, concept_id: "c1", blocks: [{ id: "b9", position: 1, kind: "interactive", body: "Slide h to zero.", formula_terms: [], interactive: null }] });
    m.currentSession.mockResolvedValue({ session: null });
    m.visualBlock.mockRejectedValue(new ApiError(404, "not_found", "That block was not found."));
    render(<LessonReader conceptId="c1" />);
    expect(await screen.findByText("Slide h to zero.")).toBeInTheDocument();
    await waitFor(() => expect(m.visualBlock).toHaveBeenCalledWith("b9"));
  });

  it("the topic's progress screen offers the topic test", async () => {
    m.learnerConcept.mockResolvedValue({ concept_id: "c1", name: "Slope", state: "shaky", evidence_note: "2 wrong of 3", evidence_count: 3, wrong_count: 2, estimate_confidence: "low", last_practised_at: null, beliefs: [] });
    m.rootCause.mockRejectedValue(new ApiError(409, "not_failed_twice", "The prerequisite check starts after two wrong tries."));
    render(<LearnerConceptScreen conceptId="c1" />);
    expect(await screen.findByRole("link", { name: "Take the topic test" })).toHaveAttribute("href", "/learn/concept/c1/test");
    expect(await screen.findByText("The prerequisite check starts after two wrong tries.")).toBeInTheDocument();
  });
});

const walk = (over: Partial<S["WalkView"]>): S["WalkView"] => ({
  walk_id: "w1",
  concept_id: "c1",
  concept_name: "Chain rule",
  complete: false,
  root: null,
  chain: [],
  checked: [],
  pending: [{ concept_id: "p1", name: "Limits" }],
  depth: 1,
  choice: null,
  message: "Two earlier topics may be part of this.",
  ...over,
});

describe("root check from the diagnosis", () => {
  it("offers the short checks while earlier topics still need one", () => {
    render(<WalkCard conceptId="c1" walk={walk({})} />);
    expect(hrefOf("Start the short checks")).toBe("/progress/concept/c1/root-check");
    expect(screen.getByText(/1 earlier topic needs a short check: Limits/)).toBeInTheDocument();
  });

  it("once complete, the choice is sent to the API", async () => {
    const done = walk({ complete: true, pending: [], root: { concept_id: "p1", name: "Limits" }, chain: [{ concept_id: "c1", name: "Chain rule" }, { concept_id: "p1", name: "Limits" }] });
    m.chooseRootCause.mockResolvedValue({ ...done, choice: "carry_on" });
    render(<WalkCard conceptId="c1" walk={done} />);
    expect(screen.queryByRole("link", { name: "Start the short checks" })).toBeNull();
    expect(hrefOf(/Where it may start: Limits/)).toBe("/learn/concept/p1");
    fireEvent.click(screen.getByRole("button", { name: "Carry on with this topic" }));
    expect(await screen.findByText(/Okay, carry on/)).toBeInTheDocument();
    expect(m.chooseRootCause).toHaveBeenCalledWith("c1", "carry_on");
  });
});
