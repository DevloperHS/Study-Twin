import type { Page } from "@playwright/test";
import { expect, press, seededIds, test } from "./fixtures";

/** Wait until the service worker controls the page and has cached the shell and static files. */
async function waitForOfflineReady(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const shell = await caches.open("shell-v1").then((c) => c.keys());
        const stat = await caches.open("static-v1").then((c) => c.keys());
        return shell.length >= 8 && stat.length > 3;
      }),
    )
    .toBe(true);
}

test.describe("notes and offline", () => {
  test.beforeEach(async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("one tap saves a note; it appears in Notes and can be edited", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await press(page.getByTestId("formula-token").first());
    await page.getByTestId("save-note").click();
    await expect(page.getByTestId("note-saved")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/notes");
    const note = page.getByTestId("note").first();
    await expect(note.getByTestId("note-text")).toHaveText("f(x)=x^2");
    await note.getByRole("button", { name: "Edit" }).click();
    await note.getByLabel("Edit note").fill("f(x)=x^2 is my example for the power rule");
    await note.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("note-text").first()).toHaveText("f(x)=x^2 is my example for the power rule");
    await expect(note.getByRole("link", { name: "Open the lesson" })).toHaveAttribute("href", `/lesson?c=${ids.chainId}`);
  });

  test("a saved note reaches the server (POST /notes) and an edit is sent too (PATCH)", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await press(page.getByTestId("formula-token").first());
    await page.getByTestId("save-note").click();
    await expect(page.getByTestId("note-saved")).toHaveText("Saved.");
    type Notes = { notes: { text: string; concept_id: string | null; source_block_id: string | null }[] };
    const saved = await student.api<Notes>("/api/v1/notes");
    expect(saved.json.notes).toEqual([expect.objectContaining({ text: "f(x)=x^2", concept_id: ids.chainId })]);
    expect(saved.json.notes[0].source_block_id).toBeTruthy();

    await page.keyboard.press("Escape");
    await page.goto("/notes");
    const note = page.getByTestId("note").first();
    await note.getByRole("button", { name: "Edit" }).click();
    await note.getByLabel("Edit note").fill("edited text");
    await note.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => (await student.api<Notes>("/api/v1/notes")).json.notes[0].text).toBe("edited text");
  });

  test("saved notes can be read with no internet", async ({ page, context, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await press(page.getByTestId("word-token").filter({ hasText: /^change$/ }).first());
    await page.getByTestId("save-note").click();
    await expect(page.getByTestId("note-saved")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/notes");
    await expect(page.getByTestId("note-text").first()).toHaveText("change");
    await waitForOfflineReady(page);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId("note-text").first()).toHaveText("change");
    await expect(page.getByText("You are offline", { exact: false }).first()).toBeVisible();
  });

  test("an opened lesson still opens with the network off, and AI says it needs internet", async ({ page, context, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block")).toHaveCount(3);
    await waitForOfflineReady(page);
    // The lesson response was stored by the service worker when it was opened.
    await expect
      .poll(() => page.evaluate(async () => (await caches.open("lessons-v1").then((c) => c.keys())).length))
      .toBeGreaterThanOrEqual(2);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { name: "The chain rule" })).toBeVisible();
    await expect(page.getByTestId("lesson-block")).toHaveCount(3);
    await expect(page.locator(".katex").first()).toBeVisible();
    await expect(page.getByText("You are offline", { exact: false }).first()).toBeVisible();

    await press(page.getByTestId("word-token").filter({ hasText: /^derivative$/ }).first());
    await page.getByRole("button", { name: "Explain", exact: true }).click();
    await expect(page.getByTestId("explain-problem")).toContainText("need internet");
  });

  test("a lesson that was never opened shows a clear offline message, not a blank screen", async ({ page, context, student }) => {
    const ids = await seededIds(student);
    await page.goto("/");
    await waitForOfflineReady(page);
    await context.setOffline(true);
    await page.goto(`/lesson?c=${ids.slopeId}`);
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toContainText("You are offline");
    await expect(alert).toContainText("Tests, grading, AI explanations and search need internet");
  });

  test("the service worker never stores answers, tests, explanations, search, sessions or tokens", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block")).toHaveCount(3);
    await waitForOfflineReady(page);
    // Touch the endpoints that must never be cached.
    await page.evaluate(async (token) => {
      for (const p of ["/api/v1/preferences", "/api/v1/sessions/current", "/api/v1/consent", "/api/v1/me/export"]) {
        await fetch(p, { headers: { Authorization: `Bearer ${token}` } });
      }
    }, student.token);
    const stored = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(r.url);
      return urls;
    });
    for (const bad of ["/api/v1/consent", "/api/v1/preferences", "/api/v1/sessions", "/api/v1/me/", "/api/v1/explain", "/api/v1/search", "/api/v1/learner", "/api/v1/revision", "/api/v1/notes/", "/api/v1/events", "/api/v1/reports", "supabase"]) {
      expect(stored.filter((u) => u.includes(bad) && !u.endsWith("/notes")), `cached ${bad}`).toEqual([]);
    }
    expect(stored.some((u) => u.includes("/api/v1/concepts/") && u.endsWith("/lesson"))).toBe(true);
  });
});
