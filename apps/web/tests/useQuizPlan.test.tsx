import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { quizBank } from "@/src/data/quiz";
import { PLAN_WAIT_MS, useQuizPlan } from "@/src/behaviour/useQuizPlan";
import { api, type S } from "@/src/lib/api";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useQuizPlan", () => {
  it("serves the fixed bank when the server cannot be reached", async () => {
    vi.spyOn(api, "behaviourProfile").mockRejectedValue(new Error("offline"));
    vi.spyOn(api, "behaviourFlags").mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useQuizPlan("electrostatics"));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current!.tailored).toBe(false);
    expect(result.current!.questions).toEqual(quizBank("electrostatics"));
  });

  it("waits for a server that takes a few seconds (each call took 2 to 3 s on the real database) and then tailors", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const profile: S["BehaviourProfile"] = {
      chapter_id: "electrostatics",
      pages_total: 6,
      pages_seen: [2, 3],
      notes_seconds: 60,
      pages: [
        { page: 2, seconds: 30, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0 },
        { page: 3, seconds: 30, taps: 0, slider_moves: 0, rotations: 0, lens_opens: 0 },
      ],
      quiz: { answered: 0, correct: 0, runs_finished: 0, median_answer_ms: null, median_review_ms: null, by_tier: [] },
      questions: [],
      evidence: { notes_events: 2, quiz_answers: 0, quiz_finishes: 0 },
    };
    const off: S["Flag"] = { on: false, items: [], facts: {}, basis: "floor" };
    const flags: S["FlagsOut"] = {
      chapter_id: "electrostatics",
      baseline: { page_seconds_median: null, answer_ms_median: null, pages_observed: 0, answers_observed: 0 },
      flags: { unseen_pages: off, skimmed: off, lingered: off, guess_prone: off, fast_and_wrong: off },
    };
    const later = <T,>(v: T) => new Promise<T>((resolve) => setTimeout(() => resolve(v), 5000));
    vi.spyOn(api, "behaviourProfile").mockImplementation(() => later(profile));
    vi.spyOn(api, "behaviourFlags").mockImplementation(() => later(flags));
    expect(PLAN_WAIT_MS).toBeGreaterThan(5000);
    const { result } = renderHook(() => useQuizPlan("electrostatics"));
    await vi.advanceTimersByTimeAsync(5100);
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current!.tailored).toBe(true);
    expect(result.current!.questions.length).toBeLessThan(quizBank("electrostatics").length);
  });

  it("serves the fixed bank when the server is too slow", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(api, "behaviourProfile").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "behaviourFlags").mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useQuizPlan("electrostatics"));
    await vi.advanceTimersByTimeAsync(PLAN_WAIT_MS + 100);
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current!.tailored).toBe(false);
  });

  it("leaves no timer running once the plan has arrived or the screen is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(api, "behaviourProfile").mockRejectedValue(new Error("offline"));
    vi.spyOn(api, "behaviourFlags").mockRejectedValue(new Error("offline"));
    const { result, unmount } = renderHook(() => useQuizPlan("electrostatics"));
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(vi.getTimerCount()).toBe(0);
    const again = renderHook(() => useQuizPlan("magnetism"));
    again.unmount();
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
