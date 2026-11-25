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
  await expect(magnetism).toHaveAttribute("href", "/subjects/physics/magnetism");
  const newton = page.getByRole("listitem", { name: "Newton's Laws of Motion" }).getByRole("link");
  await expect(newton).toHaveAttribute("href", "https://claude.ai/artifact/XwQmJNvR9zd3zc79toqaAg");
  await expect(newton).toHaveAttribute("target", "_blank");
  for (const el of [magnetism, newton]) {
    const box = await el.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  // Magnetism opens inside the app, in the same tab.
  await magnetism.click();
  await expect(page).toHaveURL(/\/subjects\/physics\/magnetism$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Magnetism");
  const notes = page.frameLocator('iframe[title="Magnetism notes"]');
  await expect(notes.getByRole("heading", { name: "Magnetism and Matter" })).toBeVisible();
  // Formulas and 3D figures rendered inside the notes.
  await expect(notes.locator(".katex").first()).toBeVisible();
  await expect(notes.locator("#cv1 canvas")).toBeVisible();
});

test("Focus mode: full screen notes, bar hides after 2 s and comes back on a top tap", async ({ page }) => {
  await page.goto("/subjects/physics/magnetism");
  const notes = page.frameLocator('iframe[title="Magnetism notes"]');
  await expect(notes.getByRole("heading", { name: "Magnetism and Matter" })).toBeVisible();

  const focus = page.getByRole("switch", { name: "Focus mode" });
  await focus.click();
  await expect(focus).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("link", { name: "Physics" })).toHaveCount(0);

  // The notes fill the whole screen.
  const vp = page.viewportSize()!;
  const box = await page.locator('iframe[title="Magnetism notes"]').boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0, width: vp.width, height: vp.height });

  const bar = page.getByRole("region", { name: "Focus mode on" });
  await expect(bar).toBeVisible();
  await expect(bar).toContainText("can't lock your phone");
  await expect(bar).toBeHidden({ timeout: 3500 });

  // A tap lower down (inside the notes) leaves it hidden; a tap at the top brings it back.
  await page.mouse.click(vp.width / 2, vp.height / 2);
  await expect(bar).toBeHidden();
  await page.mouse.click(vp.width / 2, 20);
  await expect(bar).toBeVisible();

  await focus.click();
  await expect(focus).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("link", { name: "Physics" })).toBeVisible();
});

test("notes pages cannot be framed by other sites", async ({ request }) => {
  const res = await request.get("/notes/magnetism/index.html");
  expect(res.ok()).toBe(true);
  expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect((await request.get("/subjects")).headers()["x-frame-options"]).toBe("DENY");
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
