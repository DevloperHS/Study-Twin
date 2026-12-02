import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { quizBank } from "@/src/data/quiz";
import { useQuizPlan } from "@/src/behaviour/useQuizPlan";
import { api } from "@/src/lib/api";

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

  it("serves the fixed bank when the server is too slow", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(api, "behaviourProfile").mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, "behaviourFlags").mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useQuizPlan("electrostatics"));
    await vi.advanceTimersByTimeAsync(3600);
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
