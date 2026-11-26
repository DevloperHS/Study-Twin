import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

test.describe("search over the real GET /search", () => {
  test.beforeEach(async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("finds a topic and the student's own note, with where each came from", async ({ page, student }) => {
    const note = await student.api("/api/v1/notes", {
      method: "POST",
      body: { text: "Remember the quokka rule for tangent slopes", kind: "explanation" },
    });
    expect(note.status).toBe(201);

    await page.goto("/search");
    await page.getByLabel("Search your notes, topics and mistakes").fill("chain rule");
    await page.getByRole("button", { name: "Search" }).click();
    const results = page.getByTestId("search-results");
    await expect(results).toContainText("The chain rule");
    await expect(results.getByTestId("search-result").first()).toContainText("Topic");

    await page.getByLabel("Search your notes, topics and mistakes").fill("quokka");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("search-results")).toContainText("quokka");
    await expect(page.getByTestId("search-results")).toContainText("From your note");
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("a result opens its lesson", async ({ page }) => {
    await page.goto("/search");
    await page.getByLabel("Search your notes, topics and mistakes").fill("chain rule");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByTestId("search-result").filter({ hasText: "The chain rule" }).first().getByRole("link").click();
    await expect(page).toHaveURL(/\/lesson\?c=/);
  });

  test("says plainly when nothing matches, and needs two characters", async ({ page }) => {
    await page.goto("/search");
    const box = page.getByLabel("Search your notes, topics and mistakes");
    await box.fill("x");
    await expect(page.getByText("Type at least two characters.")).toBeVisible();
    await box.fill("zzzqqqnothing");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("search-empty")).toContainText("Nothing found");
  });

  test("offline: search says it needs internet and the button is off", async ({ page, context }) => {
    await page.goto("/search");
    await context.setOffline(true);
    await expect(page.getByTestId("search-offline")).toContainText("Search needs internet");
    await expect(page.getByRole("button", { name: "Search" })).toHaveAttribute("aria-disabled", "true");
    await context.setOffline(false);
  });

  test("search is reachable from the main navigation", async ({ page, student }) => {
    await seededIds(student);
    await page.goto("/");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Search" }).click();
    await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
  });
});
