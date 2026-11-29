import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allow, AUTO_EXPLAIN, context, explainGeminiError, GeminiError, geminiConfig, hasPersonalData, loadRules, prompt, streamGemini, streamGeminiWithFallback, verifyUser } from "@/src/lib/lens-server";

describe("Lens server (Gemini answers grounded in the chapter)", () => {
  it("loads a book's rule data from public/notes and refuses unknown or odd names", async () => {
    const r = await loadRules("newton-laws");
    expect(r?.blocks.length).toBeGreaterThan(5);
    expect(await loadRules("../secret")).toBeNull();
    expect(await loadRules("no-such-book")).toBeNull();
  });

  it("picks the chapter text that matches the question and the selection, and keeps it small", async () => {
    const r = (await loadRules("newton-laws"))!;
    const c = context(r, "what is the resultant", "resultant", null);
    expect(c.text.toLowerCase()).toContain("resultant");
    expect(c.text.length).toBeLessThanOrEqual(5000);
    expect(c.pages.length).toBeGreaterThan(0);
  });

  it("the prompt holds only the chapter text, the selection, the question and recent turns", () => {
    const p = prompt("[page 1] Two forces…", "resultant", "why is it a diagonal?", [{ q: "a", a: "b" }]);
    expect(p).toContain("use ONLY the chapter material");
    expect(p).toContain("This chapter does not cover that.");
    expect(p).toContain("[page 1] Two forces…");
    expect(p).toContain("**Try this:**");
    expect(p).toContain("Never call it a past-year question.");
    expect(p).toContain('THE STUDENT SELECTED: "resultant"');
    expect(p).toContain("STUDENT'S QUESTION: why is it a diagonal?");
  });

  it("refuses email and phone numbers before any AI call", () => {
    expect(hasPersonalData("my mail is a.b@c.com")).toBe(true);
    expect(hasPersonalData("call 98765 43210")).toBe(true);
    expect(hasPersonalData("why is F = ma 10 times bigger?")).toBe(false);
  });

  it("limits questions per student per hour", () => {
    const t = 1_000_000;
    for (let i = 0; i < 60; i++) expect(allow("u-limit", t + i)).toBe(true);
    expect(allow("u-limit", t + 61)).toBe(false);
    expect(allow("someone-else", t)).toBe(true);
  });

  it("checks the sign-in with Supabase itself", async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify({ id: "user-1" }), { status: 200 }));
    expect(await verifyUser("tok-ok", "https://x.supabase.co", "anon", ok as unknown as typeof fetch)).toBe("user-1");
    const bad = vi.fn(async () => new Response("{}", { status: 401 }));
    expect(await verifyUser("tok-bad", "https://x.supabase.co", "anon", bad as unknown as typeof fetch)).toBeNull();
    expect(await verifyUser("", "https://x.supabase.co", "anon")).toBeNull();
  });

  it("streams Gemini's text pieces from its SSE reply, with the key in a header (not the URL)", async () => {
    const sse = ['data: {"candidates":[{"content":{"parts":[{"text":"The resultant "}]}}]}', 'data: {"candidates":[{"content":{"parts":[{"text":"is the diagonal."}]}}]}', ""].join("\n");
    let seen: { url: string; init: RequestInit } | undefined;
    const fake = vi.fn(async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(sse, { status: 200 });
    });
    const stream = await streamGemini("prompt", "KEY", "gemini-3.8-flash", fake as unknown as typeof fetch);
    const text = await new Response(stream).text();
    expect(text).toBe("The resultant is the diagonal.");
    expect(seen!.url).toContain("gemini-3.8-flash:streamGenerateContent?alt=sse");
    expect(seen!.url).not.toContain("KEY");
    expect((seen!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe("KEY");
  });

  it("takes the Gemini key from apps/web env first, else only the GEMINI_ lines of the repo's .env", async () => {
    expect(await geminiConfig({ GEMINI_API_KEY: "web-key" }, "/nowhere")).toEqual({ key: "web-key", model: "gemini-3.8-flash", small: "" });
    const repo = mkdtempSync(join(tmpdir(), "repo-"));
    mkdirSync(join(repo, "apps", "web"), { recursive: true });
    writeFileSync(join(repo, ".env"), "DATABASE_URL=postgres://secret\nGEMINI_API_KEY=\"root-key\"\r\nGEMINI_MODEL_MAIN=gemini-x\n");
    expect(await geminiConfig({}, join(repo, "apps", "web"))).toEqual({ key: "root-key", model: "gemini-x", small: "" });
    expect(await geminiConfig({}, "/nowhere/a/b")).toEqual({ key: "", model: "gemini-3.8-flash", small: "" });
  });

  it("turns each Gemini refusal into a clear reason (wrong key, missing model, quota)", () => {
    expect(explainGeminiError(new GeminiError(400, "API_KEY_INVALID", "API key not valid")).code).toBe("ai_key_invalid");
    expect(explainGeminiError(new GeminiError(404, "NOT_FOUND", "model not found")).code).toBe("ai_model_not_found");
    expect(explainGeminiError(new GeminiError(429, "RESOURCE_EXHAUSTED", "quota")).status).toBe(429);
  });

  it("falls back to the next model when one does not exist, then remembers the one that worked", async () => {
    const calls: string[] = [];
    const sse = 'data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}';
    const fake = vi.fn(async (url: string) => {
      const m = decodeURIComponent(url.match(/models\/([^:]+):/)![1]);
      calls.push(m);
      return m === "good-model" ? new Response(sse, { status: 200 }) : new Response('{"error":{"status":"NOT_FOUND"}}', { status: 404 });
    });
    const f = fake as unknown as typeof fetch;
    expect(await new Response(await streamGeminiWithFallback("p", "K", ["missing", "good-model"], f)).text()).toBe("ok");
    expect(calls).toEqual(["missing", "good-model"]);
    calls.length = 0;
    await new Response(await streamGeminiWithFallback("p", "K", ["missing", "good-model"], f)).text();
    expect(calls).toEqual(["good-model"]);
  });

  it("an answer that Gemini blocks or leaves empty still says something, and the last chunk is never lost", async () => {
    const blocked = vi.fn(async () => new Response('data: {"promptFeedback":{"blockReason":"SAFETY"}}', { status: 200 }));
    expect(await new Response(await streamGemini("p", "K", "m", blocked as unknown as typeof fetch)).text()).toMatch(/did not answer/);
    const noNewline = vi.fn(async () => new Response('data: {"candidates":[{"content":{"parts":[{"text":"last words"}]}}]}', { status: 200 }));
    expect(await new Response(await streamGemini("p", "K", "m", noNewline as unknown as typeof fetch)).text()).toBe("last words");
  });

  it("a busy model (5xx) gets one retry, then the next model is tried", async () => {
    const calls: string[] = [];
    const sse = 'data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}';
    const fake = vi.fn(async (url: string) => {
      const m = decodeURIComponent(url.match(/models\/([^:]+):/)![1]);
      calls.push(m);
      return m === "steady" ? new Response(sse, { status: 200 }) : new Response('{"error":{"status":"UNAVAILABLE"}}', { status: 503 });
    });
    expect(await new Response(await streamGeminiWithFallback("p", "K", ["busy-a", "steady"], fake as unknown as typeof fetch)).text()).toBe("ok");
    expect(calls).toEqual(["busy-a", "busy-a", "steady"]);
  });

  it("a Gemini that never starts answering times out (504) instead of hanging", async () => {
    const hang = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted")))));
    const t0 = Date.now();
    await expect(streamGemini("p", "K", "m", hang as unknown as typeof fetch, 150)).rejects.toMatchObject({ status: 504 });
    expect(Date.now() - t0).toBeLessThan(1000);
    // With fallbacks, the whole question stops at the deadline.
    const t1 = Date.now();
    await expect(streamGeminiWithFallback("p", "K", ["a", "b", "c"], hang as unknown as typeof fetch, { startTimeoutMs: 200, deadlineMs: 2500 })).rejects.toMatchObject({ status: 504 });
    expect(Date.now() - t1).toBeLessThan(3000);
    expect(explainGeminiError(new GeminiError(504, "TIMEOUT", "x")).code).toBe("ai_timeout");
  });

  it("no greeting or filler; plain English for the automatic explanation, the student's own style for their questions", () => {
    const auto = prompt("[page 1] text", "sel", AUTO_EXPLAIN, []);
    expect(auto).toContain("No greeting, no filler");
    expect(auto).toContain("Write in plain, neutral English.");
    expect(auto).toContain("TASK: Explain the selected text simply");
    const own = prompt("[page 1] text", "sel", "thoda asan karke samjhao", []);
    expect(own).toContain("Match the student's own language and tone");
    expect(own).toContain("STUDENT'S QUESTION: thoda asan karke samjhao");
  });

  it("the concept pack adds the part's key formulas and the book's own common-doubt notes, with pages", async () => {
    const r = (await loadRules("magnetism"))!;
    const c = context(r, "why is the torque zero at 0 degrees", "torque on a magnetic dipole", null);
    expect(c.text).toContain("KEY FORMULAS OF THIS PART:");
    expect(c.text).toMatch(/\[page \d+\]/);
  });

  it("an answer that stalls in the middle ends with a note instead of hanging", async () => {
    const stall = vi.fn(async () => new Response(new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('data: {"candidates":[{"content":{"parts":[{"text":"first part"}]}}]}\n')); },
    }), { status: 200 }));
    const t0 = Date.now();
    const text = await new Response(await streamGemini("p", "K", "m", stall as unknown as typeof fetch, 1000, 300)).text();
    expect(text).toContain("first part");
    expect(text).toContain("Gemini went quiet");
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});
