import { describe, expect, it } from "vitest";
import { classify } from "../public/sw-rules.js";

const origin = "https://app.test";
const r = (url: string, method = "GET", hasAuth = true) => classify({ url, method, hasAuth, origin });
const id = "0b9f6c1e-0000-4000-8000-000000000001";

describe("the service worker never stores assessment traffic", () => {
  it("never caches any assessment route, with or without a token, same origin or not", () => {
    const paths = [
      "assessment/diagnostics",
      "assessment/tests",
      "assessment/root-checks",
      "assessment/runs/in-progress",
      `assessment/tests/${id}`,
      `assessment/tests/${id}/answers`,
      `assessment/tests/${id}/finish`,
      `assessment/diagnostics/${id}`,
      `assessment/diagnostics/${id}/skip`,
      `assessment/root-checks/${id}`,
    ];
    for (const p of paths) {
      for (const base of ["https://api.test", origin]) {
        for (const auth of [true, false]) {
          expect(r(`${base}/api/v1/${p}`, "GET", auth), p).toBe("never");
          expect(r(`${base}/api/v1/${p}`, "POST", auth), p).toBe("never");
        }
      }
    }
  });
  it("never caches the diagnosis, the revision routes or the learner map (they hold personal evidence)", () => {
    for (const p of ["diagnosis", `diagnosis/root-cause/${id}`, "revision/due", "revision/refreshers?concept_id=x&session_id=y", `revision/why/${id}`, "revision/chapters/Chain", "learner/map"]) {
      expect(r(`https://api.test/api/v1/${p}`), p).toBe("never");
    }
  });
  it("a lesson is still cached, so the rule is not simply everything off", () => {
    expect(r(`https://api.test/api/v1/concepts/${id}/lesson`)).toBe("api-read");
  });
});
