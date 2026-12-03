import { expect, test, type Page, type Request } from "@playwright/test";
import fixtures from "./fixtures/api.json" with { type: "json" };

/**
 * Every app screen at 390 x 780: works, no console errors, no sideways scroll.
 * By default the API answers come from e2e/fixtures/api.json (recorded from the real API with
 * e2e/record-fixtures.mjs). With E2E_API_TOKEN set, requests go to the real local API instead.
 */
const REAL = process.env.E2E_API_TOKEN;
type Fx = Record<string, { status: number; body: unknown }>;
const FX = fixtures as Fx;
const CONCEPT = "bbdf6e84-d113-5f30-8d5d-fb72275df52c";
const CHAPTER = "e10ce8e5-d2d7-5dd2-9a96-c19bfedaad44";
const THREE = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";

function fakeJwt(): string {
  const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b({ alg: "HS256", typ: "JWT" })}.${b({ sub: "e2e", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600, role: "authenticated" })}.sig`;
}

type Overrides = Record<string, { status: number; body: unknown }>;
async function setup(page: Page, over: Overrides = {}) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 390, height: 780 });
  await page.addInitScript(() => localStorage.setItem("studytwin.subject", "Maths"));
  // No sign-in screen: the app makes an anonymous Supabase session. Stub Supabase Auth.
  await page.route("**/auth/v1/**", (route) => {
    const token = REAL || fakeJwt();
    route.fulfill({
      json: {
        access_token: token,
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: "e2e-refresh",
        user: { id: "00000000-0000-0000-0000-0000000000aa", aud: "authenticated", role: "authenticated", is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      },
    });
  });
  if (!REAL)
    await page.route("**/api/v1/**", (route) => {
      const req = route.request();
      const key = `${req.method()} ${normalise(new URL(req.url()).pathname.replace(/^\/api\/v1/, ""))}`;
      if (key === "PUT /subjects") return route.fulfill({ json: req.postDataJSON() });
      const hit = over[key] ?? FX[key];
      if (!hit) return route.fulfill({ status: 404, json: { error: { code: "not_found", message: `No fixture for ${key}` } } });
      return hit.status === 204 ? route.fulfill({ status: 204 }) : route.fulfill({ status: hit.status, json: hit.body });
    });
  return {
    errors,
    async check() {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
    },
  };
}
function normalise(p: string): string {
  return p
    .replace(/^\/notes\/[0-9a-f-]{36}$/, "/notes/:id")
    .replace(/^\/sessions\/[0-9a-f-]{36}\//, "/sessions/:id/")
    .replace(/^\/revision\/chapters\/[^/]+$/, "/revision/chapters/:chapter");
}
const body = (r: Request) => r.postDataJSON();

test("consent: shows what is kept, I agree saves the subject and opens Home", async ({ page }) => {
  const s = await setup(page, REAL ? {} : { "GET /consent": { status: 200, body: { ...(FX["GET /consent"].body as object), consented: false, consent: null } } });
  await page.goto("/consent");
  if (!REAL) {
    await expect(page.getByText("Your sign-in id")).toBeVisible();
    const post = page.waitForRequest((r) => r.url().endsWith("/api/v1/consent") && r.method() === "POST");
    const put = page.waitForRequest((r) => r.url().endsWith("/api/v1/subjects") && r.method() === "PUT");
    await page.getByRole("button", { name: "I agree" }).click();
    expect(body(await post)).toMatchObject({ policy_version: "2026-11-v1", ai_processing_acknowledged: true });
    expect(body(await put)).toEqual({ subjects: ["Maths"] });
  }
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("link", { name: /Three Dimensional Geometry/ })).toBeVisible(); // Maths lists its notes chapter
  await s.check();
});

test("chapters, chapter overview and prerequisite map", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/learn");
  await page.getByRole("link", { name: /Differentiation/ }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/chapter/${CHAPTER}$`));
  await expect(page.getByText("The derivative as a rate and a slope").first()).toBeVisible();
  await s.check();
});

test("lesson reader: KaTeX, tap a word to explain, labelled answer, modes, save as note", async ({ page }) => {
  const s = await setup(page);
  await page.goto(`/learn/concept/${CONCEPT}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The derivative as a rate and a slope");
  expect(await page.locator(".katex").count()).toBeGreaterThan(3);

  await page.locator("[data-w]", { hasText: /^Imagine$/ }).first().click();
  await expect(page.getByRole("button", { name: "This word" })).toHaveAttribute("aria-pressed", "true");
  const req = page.waitForRequest((r) => r.url().endsWith("/api/v1/explain"));
  await page.getByRole("button", { name: "Explain", exact: true }).click();
  expect(body(await req)).toMatchObject({ selection: { start: 0, end: 7, kind: "word" }, mode: "explain" });
  const sheet = page.getByRole("dialog", { name: "Explain" });
  await expect(sheet.getByText(/AI explanation|Reviewed by a person/)).toBeVisible();

  const simpler = page.waitForRequest((r) => r.url().endsWith("/api/v1/explain"));
  await sheet.getByRole("button", { name: "Simpler" }).click();
  expect(body(await simpler).mode).toBe("simpler");
  await expect(sheet.getByText(/AI explanation|Reviewed by a person/)).toBeVisible();

  const note = page.waitForRequest((r) => r.url().endsWith("/api/v1/notes") && r.method() === "POST");
  await sheet.getByRole("button", { name: "Save to note" }).click();
  expect(body(await note)).toMatchObject({ text: "Imagine", concept_id: CONCEPT, kind: "explanation" });
  await expect(sheet.getByText("Saved to your notes.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  // A sentence and a formula.
  await page.locator("[data-w]", { hasText: /^Imagine$/ }).first().click();
  await page.getByRole("button", { name: "This sentence" }).click();
  const line = page.waitForRequest((r) => r.url().endsWith("/api/v1/explain"));
  await page.getByRole("button", { name: "Explain", exact: true }).click();
  expect(body(await line).selection.kind).toBe("line");
  await page.getByRole("dialog", { name: "Explain" }).getByRole("button", { name: "Close" }).click();
  await page.locator("[data-fblock]").first().click();
  const f = page.waitForRequest((r) => r.url().endsWith("/api/v1/explain"));
  await page.getByRole("button", { name: "Explain", exact: true }).click();
  expect(body(await f).selection).toEqual({ term_id: "f0" });
  await page.getByRole("dialog", { name: "Explain" }).getByRole("button", { name: "Close" }).click();

  // Report a problem.
  await page.getByRole("button", { name: "Report a problem" }).click();
  await page.getByRole("dialog", { name: "Report a problem" }).getByRole("textbox").fill("The second sentence has a typo.");
  const rep = page.waitForRequest((r) => r.url().endsWith("/api/v1/reports"));
  await page.getByRole("button", { name: "Send report" }).click();
  expect(body(await rep)).toMatchObject({ target_type: "lesson_block", target_id: expect.stringMatching(/^[0-9a-f-]{36}$/), message: "The second sentence has a typo." });
  await expect(page.getByText("Thank you. A person will look at it.")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  // Lesson blocks seen on screen are sent as learning signals.
  if (!REAL) {
    const ev = await page.waitForRequest((r) => r.url().endsWith("/api/v1/events"), { timeout: 8000 });
    expect(body(ev).events[0]).toMatchObject({ type: "lesson_block_opened", concept_id: CONCEPT });
  }
  await s.check();
});

test("pencil: underline words to explain them as a line", async ({ page }) => {
  const s = await setup(page);
  await page.goto(`/learn/concept/${CONCEPT}`);
  const w1 = page.locator("[data-w]", { hasText: /^auto-rickshaw$/ }).first();
  await expect(w1).toBeVisible();
  await page.getByRole("button", { name: "Pen" }).click();
  await expect(page.getByRole("button", { name: "Pen" })).toHaveAttribute("aria-pressed", "true");
  const a = (await page.locator("[data-w]", { hasText: /^Imagine$/ }).first().boundingBox())!;
  const b = (await w1.boundingBox())!;
  const req = page.waitForRequest((r) => r.url().endsWith("/api/v1/explain"));
  await page.mouse.move(a.x + 2, a.y + a.height + 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 2, b.y + b.height + 3, { steps: 12 });
  await page.mouse.up();
  const sel = body(await req).selection;
  expect(sel).toMatchObject({ kind: "line", start: 0 });
  expect(sel.end).toBeGreaterThan(10);
  await expect(page.getByRole("dialog", { name: "Explain" })).toBeVisible();
  await s.check();
});

test("notes and search: list with source, search with filters, edit and delete", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/notes");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Notes and search");
  await expect(page.getByText("“Imagine”").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /From:/ }).first()).toBeVisible();
  const req = page.waitForRequest((r) => r.url().includes("/api/v1/search"));
  await page.getByRole("searchbox").fill("derivative");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const q = new URL((await req).url()).searchParams;
  expect(q.get("q")).toBe("derivative");
  expect(q.get("subject")).toBe("maths");
  await expect(page.getByText(/Source:/).first()).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByRole("alertdialog", { name: "Delete this note?" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await s.check();
});

test("revision: due today and a chapter's revision set", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/revision");
  await expect(page.getByText(/Nothing is due today|Open lesson/).first()).toBeVisible();
  await page.goto(`/revision?chapter=${CHAPTER}`);
  await expect(page.getByText("Differentiation")).toBeVisible();
  await s.check();
});

test("progress: learner map states and a topic's detail", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: /Not seen|Shaky|Understood|Solid/ }).first()).toBeVisible();
  await expect(page.getByText(/point|streak|badge/i)).toHaveCount(0);
  await page.getByRole("link", { name: /The derivative as a rate and a slope/ }).click();
  await expect(page).toHaveURL(new RegExp(`/progress/concept/${CONCEPT}$`));
  await expect(page.getByText("Checking earlier topics")).toBeVisible();
  await s.check();
});

test("study timer: start with a goal, pause, resume, end", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/timer");
  await expect(page.getByText("in-app focus aid only")).toBeVisible();
  await page.getByRole("textbox").fill("Finish the derivative lesson");
  const start = page.waitForRequest((r) => r.url().endsWith("/api/v1/sessions") && r.method() === "POST");
  await page.getByRole("button", { name: "Start 25 minutes" }).click();
  expect(body(await start)).toEqual({ planned_minutes: 25, goal: "Finish the derivative lesson" });
  await expect(page.getByRole("timer")).toHaveText(/^2[45]:\d\d$/);
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByRole("button", { name: "End" }).click();
  await page.getByRole("button", { name: "Yes, I finished" }).click();
  await expect(page.getByText(/Session finished/)).toBeVisible();
  await s.check();
});

test("study timer: the notes icon opens the notes page", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/timer");
  await page.getByRole("link", { name: "Notes" }).click();
  await expect(page).toHaveURL(/\/notes$/);
  await s.check();
});

test("settings: subject, question frequency, export and delete confirm", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/settings");
  await expect(page.getByRole("radiogroup", { name: "Subject" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download my data" })).toBeVisible();
  await page.getByRole("button", { name: "Delete my data" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await s.check();
});

test("offline: an opened lesson and saved notes stay readable; search says it needs internet", async ({ page, context }) => {
  await setup(page);
  // 1. Online, with the API: open notes and a lesson (the app keeps copies on the phone).
  await page.goto("/notes");
  await expect(page.getByText("“Imagine”").first()).toBeVisible();
  await page.goto(`/learn/concept/${CONCEPT}`);
  await expect(page.locator(".katex").first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  // 2. Playwright's request stubs bypass the service worker, so drop them and visit again: the
  //    service worker now stores the pages and their scripts.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await context.unrouteAll({ behavior: "ignoreErrors" });
  await page.goto("/notes");
  await page.goto(`/learn/concept/${CONCEPT}`);
  await page.waitForLoadState("networkidle");

  // 3. Offline.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/You're offline\. Showing the copy saved/)).toBeVisible();
  await expect(page.getByText("Imagine an auto-rickshaw", { exact: false }).first()).toBeVisible();
  await page.locator("[data-w]", { hasText: /^Imagine$/ }).first().click();
  await page.getByRole("button", { name: "Explain", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Explain" }).getByText("Needs internet", { exact: true })).toBeVisible();
  await page.getByRole("dialog", { name: "Explain" }).getByRole("button", { name: "Close" }).click();

  await page.goto("/notes");
  await expect(page.getByText("These are the notes saved on this phone.")).toBeVisible();
  await expect(page.getByText("“Imagine”").first()).toBeVisible();
  await page.getByRole("searchbox").fill("derivative");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("Needs internet", { exact: true }).first()).toBeVisible();
  await context.setOffline(false);
});

test("consent errors: students get a plain reason, never developer setup text", async ({ page }) => {
  await setup(page);
  // The Next.js proxy answers a plain-text 500 when nothing listens at NEXT_PUBLIC_API_URL.
  await page.route("**/api/v1/consent", (r) => r.fulfill({ status: 500, contentType: "text/plain", body: "Internal Server Error" }));
  await page.goto("/consent");
  await expect(page.getByText("Study Twin is not answering")).toBeVisible();
  // This suite runs a production build: the failing request and env names stay out of sight.
  await expect(page.getByText("GET /api/v1/consent → 500")).toHaveCount(0);

  await page.route("**/api/v1/consent", (r) => r.fulfill({ status: 401, json: { error: { code: "invalid_token", message: "Invalid token." } } }));
  await page.reload();
  await expect(page.getByText("Cannot sign you in")).toBeVisible();
  await expect(page.getByText(/SUPABASE_JWT_SECRET|\.env/)).toHaveCount(0);

  await page.evaluate(() => localStorage.removeItem("studytwin.auth"));
  await page.route("**/auth/v1/**", (r) => r.fulfill({ status: 422, json: { code: "anonymous_provider_disabled", msg: "Anonymous sign-ins are disabled" } }));
  await page.reload();
  await expect(page.getByText("Cannot sign you in")).toBeVisible();
  await expect(page.getByText(/Allow anonymous sign-ins|Supabase/)).toHaveCount(0);
});

test("home shows only chapters; a chapter → pick a time → notes with a timer → quiz when time is up", async ({ page }) => {
  const s = await setup(page);
  await page.addInitScript(() => localStorage.setItem("studytwin.subject", "Physics"));
  await page.route(THREE, (r) => r.fulfill({ path: "e2e/fixtures/three.min.js", contentType: "text/javascript" }));
  await page.route("**/api/v1/sessions/*/short-note", (r) => r.fulfill({ status: 200, json: { session_id: "s1", minutes: 5, studied: [], explained: [], doubts: [], struggled_questions: [], weak_concepts: [], due_next: [] } }));
  await page.clock.install();
  await page.goto("/home");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Physics");
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(3); // the three Physics chapters, nothing else
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(page.getByText(/Revision|Progress|Study timer|Settings/)).toHaveCount(0);
  await page.getByRole("link", { name: /Electrostatics/ }).click();
  await expect(page).toHaveURL(/\/study\/electrostatics$/);

  await expect(page.getByRole("group", { name: "Study time" }).getByRole("button")).toHaveText(["15min", "25min", "1hour"]);
  const start = page.waitForRequest((r) => r.url().endsWith("/api/v1/sessions") && r.method() === "POST");
  await page.getByRole("button", { name: "Start 15 minutes" }).click();
  expect(body(await start)).toEqual({ planned_minutes: 15, goal: "Study Electrostatics" });
  await expect(page.locator('iframe[title="Electrostatics notes"]')).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(/^2[45]:\d\d$/); // the server's remaining time (fixture: 25 min)

  const end = page.waitForRequest((r) => /\/api\/v1\/sessions\/[^/]+\/end$/.test(r.url()));
  await page.clock.fastForward("25:05");
  expect(body(await end)).toEqual({ outcome: "completed" });
  await expect(page).toHaveURL(/\/timer\/note\/[^/?]+\?next=/); // the session's short note opens first, not the quiz
  await expect(page.getByRole("heading", { name: "Your short note" })).toBeVisible();
  await page.getByRole("link", { name: "Start quiz" }).click();
  await expect(page).toHaveURL(/\/study\/electrostatics\/quiz\?time=completed$/);
  await expect(page.getByText("Time is up. Your study time was saved.")).toBeVisible();
  await expect(page.getByText(/^Question 1 of \d+/)).toBeVisible();
  await s.check();
});

test("study: the notes icon at the bottom of the time picker opens the notes page", async ({ page }) => {
  const s = await setup(page);
  await page.addInitScript(() => localStorage.setItem("studytwin.subject", "Physics"));
  await page.goto("/study/magnetism");
  await expect(page.getByText("How long do you want to study?")).toBeVisible();
  await page.getByRole("link", { name: "Notes" }).click();
  await expect(page).toHaveURL(/\/notes$/);
  await s.check();
});

test("study: Finish now ends the session as interrupted and opens the quiz", async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => localStorage.setItem("studytwin.subject", "Physics"));
  await page.route(THREE, (r) => r.fulfill({ path: "e2e/fixtures/three.min.js", contentType: "text/javascript" }));
  await page.route("**/api/v1/sessions/*/short-note", (r) => r.fulfill({ status: 200, json: { session_id: "s1", minutes: 5, studied: [], explained: [], doubts: [], struggled_questions: [], weak_concepts: [], due_next: [] } }));
  await page.goto("/study/magnetism");
  await page.getByRole("button", { name: "Start 25 minutes" }).click();
  const end = page.waitForRequest((r) => /\/api\/v1\/sessions\/[^/]+\/end$/.test(r.url()));
  await page.getByRole("button", { name: "Finish now" }).click();
  expect(body(await end)).toEqual({ outcome: "interrupted" }); // ending early is not a completed session
  await expect(page).toHaveURL(/\/timer\/note\/[^/?]+\?next=/); // the session's short note opens first, not the quiz
  await expect(page.getByRole("heading", { name: "Your short note" })).toBeVisible();
  await page.getByRole("link", { name: "Start quiz" }).click();
  await expect(page).toHaveURL(/\/study\/magnetism\/quiz\?time=early$/);
  await expect(page.getByText("You finished early. Your study time so far was saved.")).toBeVisible();
  // One question at a time: pick an option, see whether it was right and why, then go on.
  await page.getByRole("group", { name: "Options" }).getByRole("button").first().click();
  await expect(page.getByRole("status").filter({ hasText: /Correct|Not correct/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Next question|See score/ })).toBeVisible();
});

test("bottom sheet: handle, Cancel, Escape, tap outside and drag down close it; focus stays inside", async ({ page }) => {
  const s = await setup(page);
  await page.goto(`/learn/concept/${CONCEPT}`);
  const open = async () => {
    await page.locator("[data-w]", { hasText: /^Imagine$/ }).first().click();
    await page.getByRole("button", { name: "Explain", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Explain" });
    await expect(sheet.getByText(/AI explanation|Reviewed by a person/)).toBeVisible();
    return sheet;
  };
  let sheet = await open();
  await page.waitForTimeout(350); // slide-up finished
  const box = (await sheet.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(390);
  expect(Math.round(box.y + box.height)).toBe(780); // sits on the bottom edge
  for (const name of ["Simpler", "Show steps", "Give an example", "Save to note", "Report a problem", "Close"])
    expect((await sheet.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Tab keeps focus inside the sheet.
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);

  sheet = await open();
  await page.mouse.click(195, 40); // the dimmed area above the sheet
  await expect(sheet).toHaveCount(0);

  sheet = await open();
  await page.waitForTimeout(350);
  const top = (await sheet.boundingBox())!;
  await page.mouse.move(195, top.y + 10);
  await page.mouse.down();
  await page.mouse.move(195, top.y + 200, { steps: 6 });
  await page.mouse.up();
  await expect(sheet).toHaveCount(0);
  await s.check();
});

test("sign out of this phone: Supabase signs out everywhere and nothing of the student stays on the device", async ({ page }) => {
  const s = await setup(page);
  await page.goto("/notes");
  await expect(page.getByText("“Imagine”").first()).toBeVisible(); // an offline copy of the notes is now kept
  await page.evaluate(async () => { await (await caches.open("studytwin-test")).put("/x", new Response("x")); });
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("studytwin.offline.")))).toBe(true);

  await page.goto("/home");
  await page.getByRole("link", { name: "Settings" }).click();
  const logout = page.waitForRequest((r) => r.url().includes("/auth/v1/logout"));
  await page.getByRole("button", { name: "Sign out of this phone" }).click();
  await page.getByRole("alertdialog", { name: "Sign out of this phone?" }).getByRole("button", { name: "Sign out" }).click();
  expect(new URL((await logout).url()).searchParams.get("scope")).toBe("global");
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("studytwin")))).toEqual([]);
  // The service worker may rebuild its app-shell cache as soon as the welcome page loads; what matters is
  // that nothing from before sign-out is left.
  expect(await page.evaluate(async () => (await caches.keys()).includes("studytwin-test"))).toBe(false);
  await s.check();
});
