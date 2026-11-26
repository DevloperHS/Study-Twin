import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApiFailure, apiFetch, configureApi } from "@/lib/api";

let server: http.Server;
let base = "";
let lastAuth: string | undefined;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    lastAuth = req.headers.authorization;
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/v1/ok") return void res.end(JSON.stringify({ hello: "world" }));
    if (req.url === "/api/v1/consent-needed") {
      res.statusCode = 403;
      return void res.end(JSON.stringify({ error: { code: "consent_required", message: "Please agree first." } }));
    }
    if (req.url === "/api/v1/unauth") {
      res.statusCode = 401;
      return void res.end(JSON.stringify({ error: { code: "missing_token", message: "Sign in to continue." } }));
    }
    res.statusCode = 500;
    res.end("not json");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  configureApi({ baseUrl: base, getToken: async () => "tok-123" });
});
afterAll(() => server.close());

const fail = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected the call to fail");
    },
    (e: unknown) => e as ApiFailure,
  );

describe("apiFetch", () => {
  it("sends the bearer token and returns JSON", async () => {
    expect(await apiFetch("/api/v1/ok")).toEqual({ hello: "world" });
    expect(lastAuth).toBe("Bearer tok-123");
  });
  it("maps the shared error shape", async () => {
    const e = await fail(apiFetch("/api/v1/consent-needed"));
    expect(e).toBeInstanceOf(ApiFailure);
    expect(e.code).toBe("consent_required");
    expect(e.status).toBe(403);
    expect(e.message).toBe("Please agree first.");
  });
  it("maps a 401", async () => {
    const e = await fail(apiFetch("/api/v1/unauth"));
    expect(e.code).toBe("missing_token");
  });
  it("survives a non JSON server error", async () => {
    const e = await fail(apiFetch("/api/v1/boom"));
    expect(e).toBeInstanceOf(ApiFailure);
    expect(e.status).toBe(500);
    expect(e.code).toBe("server_error");
  });
  it("reports a network failure as offline", async () => {
    configureApi({ baseUrl: "http://127.0.0.1:1", getToken: async () => null });
    const e = await fail(apiFetch("/api/v1/ok"));
    expect(e).toBeInstanceOf(ApiFailure);
    expect(e.code).toBe("network");
    configureApi({ baseUrl: base, getToken: async () => "tok-123" });
  });
});
