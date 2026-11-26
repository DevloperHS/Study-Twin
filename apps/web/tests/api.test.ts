import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ token: "tok-1", reset: vi.fn() }));
vi.mock("@/src/lib/session", () => ({
  accessToken: vi.fn(async () => session.token),
  resetSession: session.reset,
  SessionError: class extends Error {},
}));

import { api, ApiError, onConsentRequired, request } from "@/src/lib/api";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  session.token = "tok-1";
  session.reset.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("calls same-origin /api/v1 with the session's bearer token", async () => {
    fetchMock.mockResolvedValue(json(200, { subjects: ["Maths"] }));
    await expect(api.subjects()).resolves.toEqual({ subjects: ["Maths"] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/subjects");
    expect(init.headers.Authorization).toBe("Bearer tok-1");
  });

  it("turns the shared error shape into ApiError", async () => {
    fetchMock.mockResolvedValue(json(422, { error: { code: "selection_invalid", message: "Pick inside the block." } }));
    const e = await api.explain({ block_id: "b", selection: { start: 0, end: 1, kind: "word" } }).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 422, code: "selection_invalid", message: "Pick inside the block." });
  });

  it("on 401 drops the session, gets a new token and retries once", async () => {
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: "invalid_token", message: "x" } })).mockResolvedValueOnce(json(200, { ok: 1 }));
    session.reset.mockImplementation(async () => { session.token = "tok-2"; });
    await expect(request("GET", "/x")).resolves.toEqual({ ok: 1 });
    expect(session.reset).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer tok-2");
  });

  it("tells listeners when consent is required", async () => {
    const fn = vi.fn();
    const off = onConsentRequired(fn);
    fetchMock.mockResolvedValue(json(403, { error: { code: "consent_required", message: "Please accept" } }));
    await expect(api.due()).rejects.toMatchObject({ code: "consent_required" });
    expect(fn).toHaveBeenCalledTimes(1);
    off();
  });

  it("fails fast when offline, without calling the network", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    await expect(api.due()).rejects.toMatchObject({ code: "offline" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("encodes path ids and drops empty query values", async () => {
    fetchMock.mockResolvedValue(json(200, { query: "a b", mode: "keyword_only", notice: null, results: [] }));
    await api.search({ q: "a b", type: "", chapter_id: undefined });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/search?q=a+b");
    fetchMock.mockResolvedValue(json(200, {}));
    await api.chapters("maths");
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/subjects/maths/chapters");
  });
});
