import { expect, test } from "@playwright/test";

test("Welcome -> Subjects -> Physics topics", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn Forward, Fix Backward");

  await page.getByRole("link", { name: "Let's Go" }).click();
  await expect(page).toHaveURL(/\/subjects$/);
  await expect(page.getByRole("heading", { name: "Pick Your Subject" })).toBeVisible();

  const cont = page.getByRole("button", { name: "Continue" });
  const physics = page.getByRole("radio", { name: /Physics/ });
  const maths = page.getByRole("radio", { name: /Mathematics/ });
  await expect(physics).toHaveAttribute("aria-checked", "true");
  await expect(cont).toBeEnabled();

  // Radio behaviour: tapping Maths moves the selection off Physics.
  await maths.click();
  await expect(maths).toHaveAttribute("aria-checked", "true");
  await expect(physics).toHaveAttribute("aria-checked", "false");

  // Arrow keys move it back.
  await maths.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(physics).toBeFocused();
  await expect(physics).toHaveAttribute("aria-checked", "true");

  // Tap targets are at least 44 px (PRD 2.12).
  for (const el of [physics, maths, cont]) {
    const box = await el.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
  }

  await cont.click();
  await expect(page).toHaveURL(/\/subjects\/physics$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Physics");

  const electro = page.getByRole("listitem", { name: "Electrostatics" });
  await expect(electro.getByText("Coming soon")).toBeVisible();

  const magnetism = page.getByRole("listitem", { name: "Magnetism" }).getByRole("link");
  await expect(magnetism).toHaveAttribute("href", "https://claude.ai/artifact/XjbJqpKKGgSUZyvQiFk75W");
  await expect(magnetism).toHaveAttribute("target", "_blank");
  const newton = page.getByRole("listitem", { name: "Newton's Laws of Motion" }).getByRole("link");
  await expect(newton).toHaveAttribute("href", "https://claude.ai/artifact/XwQmJNvR9zd3zc79toqaAg");
  for (const el of [magnetism, newton]) {
    const box = await el.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  // A notes button opens a new tab and leaves the topics page in place.
  await page.context().route("https://claude.ai/**", (route) => route.fulfill({ body: "notes" }));
  const [popup] = await Promise.all([page.waitForEvent("popup"), magnetism.click()]);
  expect(popup.url()).toBe("https://claude.ai/artifact/XjbJqpKKGgSUZyvQiFk75W");
  await expect(page).toHaveURL(/\/subjects\/physics$/);
});

test("other subjects show Topics coming soon", async ({ page }) => {
  await page.goto("/subjects");
  await page.getByRole("radio", { name: /Chemistry/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/subjects\/chemistry$/);
  await expect(page.getByRole("heading", { name: "Topics coming soon" })).toBeVisible();
  await page.getByRole("link", { name: "Subjects" }).click();
  await expect(page).toHaveURL(/\/subjects$/);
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
  await expect(page.getByRole("heading", { name: "Pick Your Subject" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(false);
});
