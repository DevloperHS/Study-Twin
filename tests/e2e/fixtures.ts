import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";

export const API = "http://127.0.0.1:8123";
const SECRET = "e2e-secret-which-is-long-enough-for-hs256";
// Matches NEXT_PUBLIC_SUPABASE_URL in playwright.config.ts: the Supabase auth library stores the session under sb-<first label>-auth-token.
export const STORAGE_KEY = "sb-e2e-auth-token";

const b64 = (o: object | Buffer) => Buffer.from(o instanceof Buffer ? o : JSON.stringify(o)).toString("base64url");

/** A REAL JWT, signed with the secret the real API verifies (HS256, audience "authenticated"). */
export function signJwt(sub: string, ttlSeconds = 3600): { token: string; exp: number } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub, aud: "authenticated", role: "authenticated", exp, iat: exp - ttlSeconds });
  const sig = b64(crypto.createHmac("sha256", SECRET).update(`${head}.${body}`).digest());
  return { token: `${head}.${body}.${sig}`, exp };
}

export type Student = {
  sub: string;
  token: string;
  /** Call the real API as this student. */
  api: <T = unknown>(path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; json: T }>;
  /** Put a real session in the browser storage, in the Supabase format, before the page loads. */
  signIn: (page: Page) => Promise<void>;
  /** Record consent and pick subjects through the real API. */
  onboard: (subjects?: string[]) => Promise<void>;
  /** Store three wrong topic-test answers for a concept (stands in for the assessment screen, which does not exist yet). */
  failConcept: (conceptName: string) => void;
};

export const test = base.extend<{ student: Student }>({
  student: async ({}, use) => {
    const sub = `e2e-${crypto.randomUUID()}`;
    const { token, exp } = signJwt(sub);
    const api: Student["api"] = async (path, init = {}) => {
      const res = await fetch(API + path, {
        method: init.method ?? "GET",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      const text = await res.text();
      return { status: res.status, json: (text ? JSON.parse(text) : null) as never };
    };
    const session = {
      access_token: token,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: exp,
      refresh_token: "e2e-refresh-token",
      user: { id: sub, aud: "authenticated", role: "authenticated", email: "student@example.test", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    };
    await use({
      sub,
      token,
      api,
      signIn: (page) => page.context().addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]),
      failConcept: (conceptName) => {
        execFileSync("uv", ["run", "--frozen", "python", path.resolve(__dirname, "harness/seed_attempts.py"), sub, conceptName], {
          cwd: path.resolve(__dirname, "../../apps/api"),
          stdio: "pipe",
        });
      },
      onboard: async (subjects = ["Maths"]) => {
        const consent = await api<{ policy: { version: string } }>("/api/v1/consent");
        await api("/api/v1/consent", { method: "POST", body: { policy_version: consent.json.policy.version, ai_processing_acknowledged: true } });
        await api("/api/v1/subjects", { method: "PUT", body: { subjects } });
      },
    });
  },
});

export { expect };

/** Tap on touch devices, click on the laptop. Select mode must work with a plain tap. */
export async function press(locator: Locator): Promise<void> {
  if (test.info().project.use.hasTouch) await locator.tap();
  else await locator.click();
}

type Chapter = { id: string; title: string };
type Overview = { concepts: { id: string; name: string }[] };

/** Looks the seeded content up through the real API. */
export async function seededIds(student: Student) {
  const list = await student.api<{ chapters: Chapter[] }>("/api/v1/subjects/maths/chapters");
  const diff = list.json.chapters.find((c) => c.title === "Differentiation basics")!;
  const apps = list.json.chapters.find((c) => c.title === "Using derivatives")!;
  const overview = await student.api<Overview>(`/api/v1/chapters/${diff.id}`);
  const chain = overview.json.concepts.find((c) => c.name === "The chain rule")!;
  const slope = overview.json.concepts.find((c) => c.name === "Slope of a line")!;
  const appsOverview = await student.api<Overview>(`/api/v1/chapters/${apps.id}`);
  const maxima = appsOverview.json.concepts.find((c) => c.name === "Finding maxima")!;
  // The learner model and the assessment routes name a chapter by the text stored on its concepts.
  const map = await student.api<{ concepts: { concept_id: string; chapter: string }[] }>("/api/v1/learner/map");
  const nameOf = (id: string) => map.json.concepts.find((c) => c.concept_id === id)!.chapter;
  const appsName = nameOf(maxima.id);
  return {
    diffId: diff.id,
    appsId: apps.id,
    chainId: chain.id,
    slopeId: slope.id,
    maximaId: maxima.id,
    diffName: nameOf(chain.id),
    appsName,
    /** The diagnostic screen address for the "Using derivatives" chapter. */
    appsDiagnostic: `/diagnostic?chapter=${encodeURIComponent(appsName)}&subject=maths&cid=${apps.id}`,
  };
}

export async function noSidewaysScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 0 && document.body.scrollWidth <= window.innerWidth);
}

/** Visible interactive controls smaller than 44 x 44 CSS px (a checkbox counts through its label). */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const sel = "a[href], button, input, select, textarea, summary, [role=button]";
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      let box = el;
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) box = el.closest("label") ?? el;
      const r = box.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.classList.contains("sr-only") || el.closest(".sr-only")) continue;
      if (r.height < 43.5 || r.width < 43.5) out.push(`${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return out;
  });
}
