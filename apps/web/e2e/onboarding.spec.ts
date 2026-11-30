import { expect, test, type Page } from "@playwright/test";

const THREE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
/** solid-state.html loads three.js r128 from cdnjs; serve the identical local copy so tests work offline. */
async function serveThreeLocally(page: Page) {
  await page.route(THREE_CDN, (route) => route.fulfill({ path: "e2e/fixtures/three.min.js", contentType: "text/javascript" }));
}
// Every notes book loads three.js r128 from cdnjs (as the template does); the test machine has no internet.
test.beforeEach(async ({ page }) => serveThreeLocally(page));

test("Welcome -> Subjects -> Physics topics", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Learn Forward, Fix Backward");

  await page.goto("/subjects");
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

  // Continue goes to the consent screen; the 3D notes stay reachable at /subjects/<slug>.
  await cont.click();
  await expect(page).toHaveURL(/\/consent$/);
  await page.goto("/subjects/physics");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Physics");

  const electro = page.getByRole("listitem", { name: "Electrostatics" }).getByRole("link");
  await expect(electro).toHaveAttribute("href", "/reader/electrostatics");

  const magnetism = page.getByRole("listitem", { name: "Magnetism" }).getByRole("link");
  await expect(magnetism).toHaveAttribute("href", "/reader/magnetism");
  const newton = page.getByRole("listitem", { name: "Newton's Laws of Motion" }).getByRole("link");
  await expect(newton).toHaveAttribute("href", "/reader/newtons-laws-of-motion");
  for (const el of [magnetism, newton]) {
    await expect(el).not.toHaveAttribute("target");
    const box = await el.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  // Magnetism opens in the Reader, in the same tab; Back returns to the topics.
  await magnetism.click();
  await expect(page).toHaveURL(/\/reader\/magnetism$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Magnetism");
  const notes = page.frameLocator('iframe[title="Magnetism notes"]');
  await expect(notes.getByRole("heading", { name: "Magnetism and Matter" })).toBeVisible();
  await expect(notes.locator(".page.show h1")).toHaveText("Magnetism and Matter");
  await expect(notes.getByRole("button", { name: "Menu" })).toBeVisible(); // page controls live in the ⋮ menu
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/subjects\/physics$/);

  // Newton's Laws too.
  await newton.click();
  await expect(page).toHaveURL(/\/reader\/newtons-laws-of-motion$/);
  await expect(
    page.frameLocator('iframe[title="Newton\'s Laws of Motion notes"]').getByRole("heading", { name: "Resultant of Two Forces" }),
  ).toBeVisible();
});

test("Chemistry: The Solid State opens in the Reader; Voids opens page 6", async ({ page }) => {
  await serveThreeLocally(page);
  await page.goto("/subjects");
  await page.goto("/subjects/chemistry");

  const card = page.getByRole("listitem", { name: "The Solid State" });
  await expect(card).toContainText("NCERT Class 12, Unit 1");
  await card.getByRole("link", { name: "Voids (page 6)" }).click();
  await expect(page).toHaveURL(/\/reader\/solid-state\?page=6$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Solid State");

  const frame = page.locator('iframe[title="The Solid State notes"]');
  await expect(frame).toHaveAttribute("src", "/notes/solid-state.html#page6");
  await expect(frame).toHaveAttribute("allow", "autoplay");
  const book = page.frameLocator('iframe[title="The Solid State notes"]');
  await expect(book.getByRole("heading", { name: "Voids — Tetrahedral and Octahedral" })).toBeVisible();

  // The book's own controls work inside the app: next page...
  await book.getByRole("button", { name: "Menu" }).click(); // page controls live in the ⋮ menu
  await book.getByRole("button", { name: "Next page" }).click();
  await expect(book.getByRole("heading", { name: "Size of a Void and Formula from Voids" })).toBeVisible();
  await expect(book.locator("#bt")).toHaveText("7 / 13"); // turn animation finished
  await book.locator("body").press("Escape"); // close the menu
  // ...and the page curl follows a finger swipe (right-to-left = next page) on the page text.
  const box = (await frame.boundingBox())!;
  const y = box.y + 140;
  await page.mouse.move(box.x + box.width - 30, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, y, { steps: 12 });
  await page.mouse.up();
  await expect(book.getByRole("heading", { name: "Packing Efficiency" })).toBeVisible();
  await expect(book.locator("#bt")).toHaveText("8 / 13");

  // Local notes: no new-tab fallback.
  await expect(page.getByRole("link", { name: /Open in new tab/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/subjects\/chemistry$/);
});

test("Reader at 390 px: mobile layout, header on top, notes fill the rest", async ({ page }) => {
  await serveThreeLocally(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reader/solid-state");
  const book = page.frameLocator('iframe[title="The Solid State notes"]');
  await expect(book.getByRole("heading", { name: "The Solid State", exact: true })).toBeVisible();

  const header = await page.locator("header").boundingBox();
  const frame = await page.locator('iframe[title="The Solid State notes"]').boundingBox();
  expect(header).toMatchObject({ x: 0, y: 0, width: 390 });
  expect(frame!.x).toBe(0);
  expect(frame!.width).toBe(390);
  expect(frame!.y).toBe(header!.height);
  expect(frame!.y + frame!.height).toBe(844);
  // Header is the brand teal.
  await expect(page.locator("header")).toHaveCSS("background-color", "rgb(11, 104, 95)");
  // Slim header (48 px) and no extra scroll: the page is exactly one screen.
  expect(header!.height).toBe(48);
  expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([390, 844]);
  // The book's controls are in its ⋮ menu.
  await book.getByRole("button", { name: "Menu" }).click();
  await expect(book.getByRole("slider", { name: "Page" })).toBeVisible();
});

test("Reader is a 390 px phone card, centred, on wide screens; unknown notes show not found", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto("/reader/magnetism");
  const box = await page.locator('iframe[title="Magnetism notes"]').boundingBox();
  expect(box!.width).toBe(390);
  expect(box!.x).toBe(305);
  // The shell streams first (status 200), then the app's not-found page (app/not-found.tsx) shows.
  await page.goto("/reader/not-a-topic");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/home");
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("Focus mode: full screen notes, bar hides after 2 s and comes back on a top tap", async ({ page }) => {
  await page.goto("/reader/magnetism");
  const notes = page.frameLocator('iframe[title="Magnetism notes"]');
  await expect(notes.getByRole("heading", { name: "Magnetism and Matter" })).toBeVisible();

  const focus = page.getByRole("switch", { name: "Focus mode" });
  await focus.click();
  await expect(focus).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);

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
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
});

test("notes pages cannot be framed by other sites", async ({ request }) => {
  for (const path of ["/notes/magnetism.html", "/notes/solid-state.html"]) {
    const res = await request.get(path);
    expect(res.ok()).toBe(true);
    expect(res.headers()["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  }
  expect((await request.get("/subjects")).headers()["x-frame-options"]).toBe("DENY");
});

test("subjects without topics show Topics coming soon", async ({ page }) => {
  await page.goto("/subjects");
  await page.goto("/subjects/biology");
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
