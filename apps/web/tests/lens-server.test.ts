import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allow, context, geminiConfig, hasPersonalData, loadRules, prompt, streamGemini, verifyUser } from "@/src/lib/lens-server";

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
    expect(c.text.length).toBeLessThanOrEqual(3500);
    expect(c.pages.length).toBeGreaterThan(0);
  });

  it("the prompt holds only the chapter text, the selection, the question and recent turns", () => {
    const p = prompt("[page 1] Two forces…", "resultant", "why is it a diagonal?", [{ q: "a", a: "b" }]);
    expect(p).toContain("ONLY the chapter text");
    expect(p).toContain("This chapter does not cover that.");
    expect(p).toContain("[page 1] Two forces…");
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
    for (let i = 0; i < 30; i++) expect(allow("u-limit", t + i)).toBe(true);
    expect(allow("u-limit", t + 31)).toBe(false);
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
    expect(await geminiConfig({ GEMINI_API_KEY: "web-key" }, "/nowhere")).toEqual({ key: "web-key", model: "gemini-3.8-flash" });
    const repo = mkdtempSync(join(tmpdir(), "repo-"));
    mkdirSync(join(repo, "apps", "web"), { recursive: true });
    writeFileSync(join(repo, ".env"), "DATABASE_URL=postgres://secret\nGEMINI_API_KEY=\"root-key\"\r\nGEMINI_MODEL_MAIN=gemini-x\n");
    expect(await geminiConfig({}, join(repo, "apps", "web"))).toEqual({ key: "root-key", model: "gemini-x" });
    expect(await geminiConfig({}, "/nowhere/a/b")).toEqual({ key: "", model: "gemini-3.8-flash" });
  });
});
