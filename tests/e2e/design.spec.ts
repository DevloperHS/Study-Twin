import type { Page } from "@playwright/test";
import { expect, seededIds, test } from "./fixtures";

// PRD 2.12: white page, black text, Inter, one blue accent (only the tracked number), one black main button at the bottom.

async function bluePixels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const isBlue = (c: string) => {
      const m = c.match(/rgba?\((\d+), (\d+), (\d+)/);
      if (!m) return false;
      const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
      return b > 150 && b - r > 60 && b - g > 40;
    };
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const s = getComputedStyle(el);
      if ([s.color, s.backgroundColor, s.borderTopColor, s.outlineColor].some(isBlue)) {
        if (el.matches("[data-tracked-number]")) continue;
        out.push(`${el.tagName}.${String(el.className).slice(0, 40)}`);
      }
    }
    return out;
  });
}

async function checkScreen(page: Page, expectMain: boolean) {
  const style = await page.evaluate(() => {
    const b = getComputedStyle(document.body);
    return { bg: b.backgroundColor, color: b.color, font: b.fontFamily };
  });
  expect(style.bg).toBe("rgb(255, 255, 255)");
  expect(style.color).toBe("rgb(0, 0, 0)");
  expect(style.font).toContain("Inter");
  const mains = page.locator("[data-main-button]");
  expect(await mains.count()).toBeLessThanOrEqual(1);
  if (expectMain) {
    await expect(mains).toHaveCount(1);
    const box = (await mains.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(vh);
    expect(box.y + box.height).toBeGreaterThan(vh - 40);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await mains.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/rgb\((0, 0, 0|89, 89, 89)\)/);
  }
  expect(await bluePixels(page)).toEqual([]);
}

test("every screen follows the look and feel rules: white, black, Inter, one main button at the bottom, no blue outside the tracked number", async ({ page, student }) => {
  await student.onboard();
  await student.signIn(page);
  const ids = await seededIds(student);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Due today" })).toBeVisible();
  await checkScreen(page, true);

  await page.goto(`/chapter?id=${ids.diffId}`);
  await expect(page.getByRole("heading", { name: "What it covers" })).toBeVisible();
  await checkScreen(page, true);

  await page.goto(`/lesson?c=${ids.chainId}`);
  await expect(page.getByTestId("lesson-block").first()).toBeVisible();
  await checkScreen(page, true);

  await page.goto("/search");
  await checkScreen(page, true);

  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
  await checkScreen(page, true);

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "When should questions appear?" })).toBeVisible();
  await checkScreen(page, true);

  await page.goto("/timer");
  await expect(page.getByTestId("timer-honesty")).toBeVisible();
  await checkScreen(page, true);
});

test("the consent screen follows the rules too", async ({ page, student }) => {
  await student.signIn(page);
  await page.goto("/welcome");
  await expect(page.getByTestId("ai-notice")).toBeVisible();
  await checkScreen(page, true);
});

test("nothing in the app shows streaks, points, badges or leaderboards", async ({ page, student }) => {
  await student.onboard();
  await student.signIn(page);
  for (const path of ["/", "/notes", "/timer", "/settings", "/search"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const text = (await page.locator("body").innerText()).toLowerCase();
    for (const word of ["streak", "points", "badge", "leaderboard", "level up", "xp"]) expect(text, `${path} mentions ${word}`).not.toMatch(new RegExp(`\\b${word}\\b`));
  }
});
