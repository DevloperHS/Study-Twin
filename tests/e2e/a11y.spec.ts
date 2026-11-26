import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, press, seededIds, test } from "./fixtures";

async function audit(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
}

test.describe("accessibility audit (axe, WCAG 2.1 A and AA)", () => {
  test("sign-in and consent screens", async ({ page, student }) => {
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(await audit(page)).toEqual([]);

    await student.signIn(page);
    await page.goto("/welcome");
    await expect(page.getByTestId("ai-notice")).toBeVisible();
    expect(await audit(page)).toEqual([]);
  });

  test("home, chapter, lesson, notes, timer and settings", async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
    const ids = await seededIds(student);

    await page.goto("/");
    await expect(page.getByRole("link", { name: /Differentiation basics/ })).toBeVisible();
    expect(await audit(page), "home").toEqual([]);

    await page.goto(`/chapter?id=${ids.appsId}`);
    await expect(page.getByRole("heading", { name: "What it covers" })).toBeVisible();
    expect(await audit(page), "chapter").toEqual([]);

    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block")).toHaveCount(3);
    expect(await audit(page), "lesson").toEqual([]);

    await press(page.getByTestId("word-token").filter({ hasText: /^derivative$/ }).first());
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Simpler", exact: true }).click();
    await expect(page.getByTestId("explain-answer").or(page.getByTestId("explain-problem"))).toBeVisible();
    await page.getByTestId("save-note").click();
    await expect(page.getByTestId("note-saved")).toBeVisible();
    expect(await audit(page), "sheet").toEqual([]);
    await page.keyboard.press("Escape");

    await page.goto("/notes");
    await expect(page.getByTestId("note").first()).toBeVisible();
    expect(await audit(page), "notes").toEqual([]);

    await page.goto("/timer");
    await expect(page.getByTestId("timer-honesty")).toBeVisible();
    expect(await audit(page), "timer").toEqual([]);

    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "When should questions appear?" })).toBeVisible();
    expect(await audit(page), "settings").toEqual([]);

    await page.goto("/search");
    await page.getByLabel("Search your notes, topics and mistakes").fill("chain rule");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("search-results")).toBeVisible();
    expect(await audit(page), "search").toEqual([]);
  });

  test("the lesson can be used with the keyboard only", async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block")).toHaveCount(3);

    // Tab to the first formula button and open the sheet with Enter.
    const formula = page.getByTestId("formula-token").first();
    for (let i = 0; i < 40 && !(await formula.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(formula).toBeFocused();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.closest("dialog") !== null)).toBe(true);

    // Focus stays inside the sheet while tabbing, and Escape returns to the page.
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => document.activeElement?.closest("dialog") !== null)).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("motion is removed when the reader asks for reduced motion", async ({ browser, student }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", baseURL: "http://127.0.0.1:3123", viewport: { width: 360, height: 800 } });
    const page = await context.newPage();
    await student.onboard();
    await student.signIn(page);
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await press(page.getByTestId("formula-token").first());
    const animation = await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe("none");
    await context.close();
  });
});
