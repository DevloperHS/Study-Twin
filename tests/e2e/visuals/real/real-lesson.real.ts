import { expect, test } from "@playwright/test";
import crypto from "node:crypto";
import { signJwt, STORAGE_KEY } from "../../fixtures";

// The real lesson, the real routes, the real database. Nothing is faked: the interactive blocks below were imported by the real
// importer (checked against content/schema/widgets), served by the real lesson route, and planned by the real plan route.
const API = "http://127.0.0.1:8124";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function student() {
  const sub = `e2e-${crypto.randomUUID()}`;
  const { token, exp } = signJwt(sub);
  const api = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const res = await fetch(API + path, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await res.text();
    return { status: res.status, json: (text ? JSON.parse(text) : null) as Json };
  };
  const consent = await api("/api/v1/consent");
  await api("/api/v1/consent", { method: "POST", body: { policy_version: consent.json.policy.version, ai_processing_acknowledged: true } });
  await api("/api/v1/subjects", { method: "PUT", body: { subjects: ["Maths"] } });
  const session = {
    access_token: token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "e2e-refresh-token",
    user: { id: sub, aud: "authenticated", role: "authenticated", email: "student@example.test", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
  return { api, session };
}

async function ids(api: Awaited<ReturnType<typeof student>>["api"]) {
  const chapters = await api("/api/v1/subjects/maths/chapters");
  const ch = chapters.json.chapters.find((c: Json) => c.title === "Visual differentiation");
  const overview = await api(`/api/v1/chapters/${ch.id}`);
  const by = (name: string) => overview.json.concepts.find((c: Json) => c.name === name).id as string;
  return { slope: by("Slope of a line"), chain: by("The chain rule"), chapter: ch.id as string };
}

test.describe("a real lesson with interactive blocks", () => {
  test("the lesson route's interactive block renders its widget with the plan from the plan route", async ({ page }) => {
    const { api, session } = await student();
    const c = await ids(api);
    const lesson = await api(`/api/v1/concepts/${c.slope}/lesson`);
    const blk = lesson.json.blocks.find((b: Json) => b.kind === "interactive");
    expect(blk.interactive.widget).toBe("maths.tangent-explorer");
    const plan = (await api(`/api/v1/visuals/blocks/${blk.id}/plan`)).json;
    expect(plan.steps_on).toBe(true); // a concept not seen yet: small steps, steps shown

    await page.context().addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
    const events = page.waitForRequest((r) => r.url().includes("/api/v1/events") && (r.postData() ?? "").includes("widget_interacted"), { timeout: 20_000 });
    await page.goto(`/lesson?c=${c.slope}`);
    const b = page.locator('[data-testid="interactive-block"][data-widget="maths.tangent-explorer"]');
    await b.scrollIntoViewIfNeeded();
    await expect(b.getByTestId("widget")).toBeVisible({ timeout: 20_000 });
    // params came from the API: y = x², x = 1, h = 0.5, so the secant slope is exactly (1.5² - 1) / 0.5
    await expect(b.getByTestId("secant-slope")).toHaveText("2.5000");
    // plan from the API: steps on, and the API's own reason text under the widget
    await expect(b.getByTestId("steps")).toBeVisible();
    await b.getByTestId("why-version").click();
    await expect(b.getByTestId("plan-reason")).toHaveText(plan.reason);
    // an interaction is sent as a widget_interacted signal and the real API accepts it
    const accepted = page.waitForResponse((r) => r.url().includes("/api/v1/events") && r.request().method() === "POST", { timeout: 20_000 });
    await b.getByTestId("h-slider").fill("0.25");
    const body = JSON.parse((await events).postData()!);
    expect(body.events[0].details).toMatchObject({ widget: "maths.tangent-explorer", block_id: blk.id, action: "changed_param" });
    expect((await accepted).status()).toBeLessThan(300);
  });

  test("the chain rule block and the concept map block of the same lesson", async ({ page }) => {
    const { api, session } = await student();
    const c = await ids(api);
    await page.context().addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
    await page.goto(`/lesson?c=${c.chain}`);
    const chain = page.locator('[data-testid="interactive-block"][data-widget="maths.chain-rule-viewer"]');
    await chain.scrollIntoViewIfNeeded();
    await expect(chain.getByTestId("widget")).toBeVisible({ timeout: 20_000 });
    await expect(chain.getByTestId("step-title")).toHaveText("Step 1 of 5: Name the parts");

    const map = page.locator('[data-testid="interactive-block"][data-widget="core.concept-map"]');
    await map.scrollIntoViewIfNeeded();
    // the nodes come from GET /visuals/concept-map: both concepts of the chapter, with the student's state (nothing seen yet)
    await expect(map.getByTestId("map-node")).toHaveCount(2, { timeout: 20_000 });
    await expect(map.getByTestId("map-node").filter({ hasText: "Not seen" })).toHaveCount(2);
    await map.getByTestId("map-node").filter({ hasText: "The chain rule" }).click();
    await expect(map.getByTestId("node-detail")).toContainText("The chain rule");
    await expect(map.getByTestId("node-detail").getByRole("link", { name: /overview/i })).toHaveAttribute("href", new RegExp(`/lesson\\?c=${c.chain}`));
    await map.getByRole("button", { name: "Why this?" }).click();
    await expect(map.getByTestId("node-why")).toContainText("Slope of a line");
  });

  test("the lesson still reads normally: text blocks are untouched next to the widget", async ({ page }) => {
    const { api, session } = await student();
    const c = await ids(api);
    await page.context().addInitScript(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
    await page.goto(`/lesson?c=${c.slope}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    expect(await page.getByTestId("lesson-block").count()).toBeGreaterThanOrEqual(3);
  });
});
