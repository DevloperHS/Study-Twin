import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ token: "tok-old" }));
vi.mock("@/src/lib/session", () => ({
  accessToken: vi.fn(async () => session.token),
  resetSession: vi.fn(),
  SessionError: class extends Error {},
}));

import { flushEvents, sendEvent } from "@/src/lib/api";
import { canGoBackInApp, resetEntryForTests } from "@/src/lib/nav";
import { wipeDevice } from "@/src/lib/wipe";

describe("sign-out and delete clear the event queue", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ accepted: 1 }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("events queued before wipeDevice are never sent, not even with the next session", async () => {
    vi.useFakeTimers();
    sendEvent({ type: "lesson_block_opened", concept_id: "c1", details: { block_id: "b1" } } as never);
    await wipeDevice();
    session.token = "tok-new";
    await vi.advanceTimersByTimeAsync(5000);
    await flushEvents();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("without a wipe they are still sent (best effort)", async () => {
    sendEvent({ type: "lesson_block_opened", concept_id: "c1", details: { block_id: "b1" } } as never);
    await flushEvents();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/v1/events");
  });
});

describe("Supabase config in production builds", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("a missing NEXT_PUBLIC_SUPABASE_URL is a clear not_configured, not a built-in project", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.resetModules();
    const real = await vi.importActual<typeof import("@/src/lib/session")>("@/src/lib/session");
    expect(real.SUPABASE_URL).toBe("");
    await expect(real.accessToken()).rejects.toMatchObject({ code: "not_configured" });
  });

  it("development keeps the dev project as a fallback", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.resetModules();
    const real = await vi.importActual<typeof import("@/src/lib/session")>("@/src/lib/session");
    expect(real.SUPABASE_URL).toMatch(/^https:\/\/\w+\.supabase\.co$/);
  });
});

describe("in-app Back", () => {
  it("goes back only after moving to another page that grew the history", () => {
    window.history.replaceState(null, "", "/home");
    resetEntryForTests();
    expect(canGoBackInApp()).toBe(false); // opened here: Back would leave the app
    window.history.pushState(null, "", "/notes");
    expect(canGoBackInApp()).toBe(true);
    window.history.replaceState(null, "", "/home");
    expect(canGoBackInApp()).toBe(false); // back on the first page
  });

  it("a replace (study → quiz) does not count as history", () => {
    window.history.replaceState(null, "", "/study/magnetism");
    resetEntryForTests();
    window.history.replaceState(null, "", "/study/magnetism/quiz");
    expect(canGoBackInApp()).toBe(false);
  });
});

describe("motion system (app/globals.css)", () => {
  const css = readFileSync(resolve(__dirname, "../app/globals.css"), "utf8");
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));

  it("defines the motion tokens once", () => {
    for (const t of ["--motion-press", "--motion-fast", "--motion-base", "--motion-slow", "--motion-ease-out", "--motion-shift"]) expect(css).toMatch(new RegExp(`${t}:`));
  });

  it("reduced motion removes movement and makes changes instant", () => {
    expect(reduced).toMatch(/--motion-shift:\s*0px/);
    expect(reduced).toMatch(/--motion-press-scale:\s*1/);
    expect(reduced).toMatch(/--motion-nudge:\s*0px/);
    expect(reduced).toMatch(/animation-duration:\s*0\.01ms !important/);
    expect(reduced).toMatch(/animation-iteration-count:\s*1 !important/);
    expect(reduced).toMatch(/transition-duration:\s*0\.01ms !important/);
  });

  it("keyframes animate only transform and opacity", () => {
    const frames = css.match(/@keyframes[^{]+\{([\s\S]*?\n)\}/g) ?? [];
    expect(frames.length).toBeGreaterThan(4);
    for (const f of frames) {
      const props = Array.from(f.matchAll(/^\s+([a-z-]+):/gm)).map((x) => x[1]);
      for (const p of props) expect(["transform", "opacity"]).toContain(p);
    }
  });
});
