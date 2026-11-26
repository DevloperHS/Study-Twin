import { expect, test, type Page } from "@playwright/test";

async function open(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/");
  return {
    errors,
    async check() {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(errors).toEqual([]);
    },
  };
}
const dotX = async (page: Page) => (await page.getByTestId("active-dot").boundingBox())!.x;
const heading = (page: Page) => page.getByRole("heading", { level: 1 });

test("welcome carousel: swipe, dots and the yellow dot move together; Let's go only on slide 3", async ({ page }) => {
  const s = await open(page);
  const carousel = page.getByRole("region", { name: "Welcome to Study Twin" });
  await expect(carousel).toHaveAttribute("aria-roledescription", "carousel");
  await expect(heading(page)).toHaveText("Learn Forward, Fix Backward");
  await expect(page.getByRole("img", { name: /student in yellow headphones/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "1 of 3" })).toBeVisible();
  const x1 = await dotX(page);

  // Swipe left (finger down pauses auto-advance) → slide 2: text and figure change together.
  await page.mouse.move(320, 200);
  await page.mouse.down();
  await page.mouse.move(80, 210, { steps: 8 });
  await page.mouse.up();
  await expect(heading(page)).toHaveText("See it in 3D. Ask anything.");
  await expect(page.getByRole("img", { name: "See it in 3D. Ask anything." })).toBeVisible();
  await expect(page.getByRole("img", { name: /student/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Let's go" })).toHaveCount(0);
  await expect.poll(() => dotX(page)).toBeGreaterThan(x1 + 20);

  // Tap the third dot.
  await page.getByRole("button", { name: /^Slide 3 of 3/ }).click();
  await expect(heading(page)).toHaveText("Fix the real cause. Revise on time.");
  await expect(page.getByRole("img", { name: "Fix the real cause. Revise on time." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toHaveCount(0);

  // Swipe right goes back; arrow key forward.
  await page.mouse.move(80, 200);
  await page.mouse.down();
  await page.mouse.move(320, 205, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("group", { name: "2 of 3" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("group", { name: "3 of 3" })).toBeVisible();

  // Targets are at least 44 px.
  for (const b of await page.getByRole("button").all()) {
    const box = (await b.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await s.check();
  await page.getByRole("button", { name: "Let's go" }).click();
  await expect(page).toHaveURL(/\/subjects$/);
});

test("welcome carousel auto-advances every 4 s and stops on slide 3", async ({ page }) => {
  const s = await open(page);
  const x1 = await dotX(page);
  await expect(page.getByRole("group", { name: "2 of 3" })).toBeVisible({ timeout: 5500 });
  expect(await dotX(page)).toBeGreaterThan(x1);
  await expect(page.getByRole("group", { name: "3 of 3" })).toBeVisible({ timeout: 5500 });
  await expect(page.getByRole("button", { name: "Let's go" })).toBeVisible();
  await page.waitForTimeout(4500);
  await expect(page.getByRole("group", { name: "3 of 3" })).toBeVisible();
  await s.check();
});

test("reduced motion: no auto-advance, no slide animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const s = await open(page);
  await page.waitForTimeout(5000);
  await expect(page.getByRole("group", { name: "1 of 3" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(heading(page)).toHaveText("See it in 3D. Ask anything.");
  expect(await heading(page).evaluate((el) => getComputedStyle(el.parentElement!).animationName)).toBe("none");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page).toHaveURL(/\/subjects$/);
  await s.check();
});
