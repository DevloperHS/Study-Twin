import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/src/lib/session", () => ({
  accessToken: vi.fn(async () => "tok"),
  resetSession: vi.fn(),
  SessionError: class extends Error {},
}));

import { api } from "@/src/lib/api";

const ok = (body: unknown = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;
const call = (i = 0) => {
  const [url, init] = fetchMock.mock.calls[i];
  return { url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined };
};

beforeEach(() => {
  fetchMock = vi.fn(async () => ok());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("assessment and visuals routes", () => {
  it("starts each kind of run at its own route", async () => {
    await api.startDiagnostic({ chapter_id: "differentiation", subject: "maths" });
    await api.startTest({ concept_ids: ["c1"] });
    await api.startRootCheck("c1");
    expect([call(0), call(1), call(2)]).toEqual([
      { url: "/api/v1/assessment/diagnostics", method: "POST", body: { chapter_id: "differentiation", subject: "maths" } },
      { url: "/api/v1/assessment/tests", method: "POST", body: { concept_ids: ["c1"] } },
      { url: "/api/v1/assessment/root-checks", method: "POST", body: { concept_id: "c1" } },
    ]);
  });

  it("reads, answers, skips and finishes a run under its kind", async () => {
    await api.run("topic_test", "r1");
    await api.answer("root_check", "r2", { question_id: "q", selected: ["a"], confidence: "certain" });
    await api.skip("r3", "q3");
    await api.finish("diagnostic", "r3");
    await api.openRuns();
    expect(fetchMock.mock.calls.map((c) => `${c[1].method} ${c[0]}`)).toEqual([
      "GET /api/v1/assessment/tests/r1",
      "POST /api/v1/assessment/root-checks/r2/answers",
      "POST /api/v1/assessment/diagnostics/r3/skip",
      "POST /api/v1/assessment/diagnostics/r3/finish",
      "GET /api/v1/assessment/runs/in-progress",
    ]);
    expect(call(2).body).toEqual({ question_id: "q3" });
    expect(call(3).body).toEqual({});
  });

  it("reads visuals: a block, its plan and the concept map", async () => {
    await api.visualBlock("b1");
    await api.visualPlan("b1");
    await api.conceptMap({ chapter_id: "differentiation" });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/api/v1/visuals/blocks/b1",
      "/api/v1/visuals/blocks/b1/plan",
      "/api/v1/visuals/concept-map?chapter_id=differentiation",
    ]);
  });
});
