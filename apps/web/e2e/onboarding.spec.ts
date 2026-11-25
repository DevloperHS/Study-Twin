import { expect, test } from "@playwright/test";

test("Welcome -> Subjects -> Continue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn Forward, Fix Backward");

  await page.getByRole("link", { name: "Let's Go" }).click();
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.getByRole("heading", { name: "Pick Your Subjects" })).toBeVisible();

  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeDisabled();

  const physics = page.getByRole("button", { name: /Physics/ });
  const maths = page.getByRole("button", { name: /Mathematics/ });
  await physics.click();
  await maths.click();
  await expect(physics).toHaveAttribute("aria-pressed", "true");
  await expect(maths).toHaveAttribute("aria-pressed", "true");
  await expect(cont).toBeEnabled();

  // Tap targets are at least 44 px (PRD 2.12).
  for (const el of [physics, maths, cont]) {
    const box = await el.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }

  await cont.click();
  await expect(page).toHaveURL(/\/consent$/);
  await expect(page.getByText("You picked: Physics, Mathematics.")).toBeVisible();
});

test("serves an installable manifest", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
});

test("app shell opens offline after the first visit", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto("/subjects");
  await expect(page.getByRole("heading", { name: "Pick Your Subjects" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(false);
});
