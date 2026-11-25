import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS shared with the service worker
import rules from "../public/sw-rules.js";

const origin = "https://app.test";
const api = "https://api.test";
const r = (url: string, method = "GET", hasAuth = false) => rules.classify({ url, method, hasAuth, origin });

describe("service worker cache rules", () => {
  it("never caches anything but GET", () => {
    expect(r(`${api}/api/v1/concepts/1/lesson`, "POST", true)).toBe("never");
  });
  it("caches opened lessons and chapters network first", () => {
    expect(r(`${api}/api/v1/concepts/abc/lesson`, "GET", true)).toBe("api-read");
    expect(r(`${api}/api/v1/chapters/abc`, "GET", true)).toBe("api-read");
    expect(r(`${api}/api/v1/concepts/abc`, "GET", true)).toBe("api-read");
    expect(r(`${api}/api/v1/subjects/maths/chapters`, "GET", true)).toBe("api-read");
  });
  it("never caches tests, answers, explain, search, graded responses, personal data or sessions", () => {
    for (const p of [
      "explain", "search", "questions/1", "attempts", "tests/3", "assessment/x", "diagnostic/x",
      "me/export", "me", "sessions/current", "preferences", "consent", "notes", "events", "reports",
      "answers/1", "grade",
    ]) {
      expect(r(`${api}/api/v1/${p}`)).toBe("never");
    }
  });
  it("never caches Supabase auth traffic", () => {
    expect(r("https://abc.supabase.co/auth/v1/token?grant_type=refresh_token")).toBe("never");
    expect(r("https://abc.supabase.co/auth/v1/user")).toBe("never");
  });
  it("caches static assets cache first", () => {
    expect(r(`${origin}/_next/static/chunks/a.js`)).toBe("static");
    expect(r(`${origin}/icons/icon-192.png`)).toBe("static");
  });
  it("treats same-origin navigations as shell", () => {
    expect(r(`${origin}/lesson?c=1`)).toBe("shell");
    expect(r(`${origin}/notes`)).toBe("shell");
  });
  it("ignores other origins", () => {
    expect(r("https://example.com/x.js")).toBe("never");
  });
});
