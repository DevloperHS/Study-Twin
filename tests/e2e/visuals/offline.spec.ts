import { expect, test, type Page } from "@playwright/test";
import { block, openGallery, ready } from "./helpers";

// Needs the production build: the service worker is only registered there.
test.skip(!!process.env.E2E_DEV, "the service worker runs in the production build only");
test.skip(({ browserName }) => browserName !== "chromium", "service worker test");

async function waitForShellAndChunks(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const shell = await caches.open("shell-v1").then((c) => c.keys());
        const stat = await caches.open("static-v1").then((c) => c.keys());
        return shell.some((r) => new URL(r.url).pathname === "/visuals") && stat.length > 3;
      }),
    )
    .toBe(true);
}

test.describe("offline", () => {
  test("an opened widget works with the network off; one that was never opened shows its steps", async ({ page, context }) => {
    // first visit: the worker installs; the second visit is controlled by it and stores the shell and the widget's chunk
    await openGallery(page, "?only=maths.tangent-explorer");
    await ready(page, "maths.tangent-explorer");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await ready(page, "maths.tangent-explorer");
    await waitForShellAndChunks(page);

    await context.setOffline(true);
    await page.reload();
    const b = await ready(page, "maths.tangent-explorer");
    await expect(b).toHaveAttribute("data-mode", "widget");
    await b.getByTestId("h-slider").fill("0.5");
    await expect(b.getByTestId("secant-slope")).toHaveText("2.5000");
    await b.getByRole("button", { name: "Halve h" }).click();
    await expect(b.getByTestId("secant-slope")).toHaveText("2.2500");

    // never opened before: its code was never stored, so the static steps appear (the page itself comes from the stored shell)
    await page.goto("/visuals?only=bio.step-animation");
    const bio = block(page, "bio.step-animation");
    await expect(bio.getByTestId("static-fallback")).toBeVisible({ timeout: 20_000 });
    await expect(bio.getByTestId("static-fallback")).toContainText("could not load");
    await expect(bio.getByTestId("fallback-steps").getByRole("listitem")).toHaveCount(4);
    await context.setOffline(false);
  });

  test("the worker never stores plans, answers or events", async ({ page }) => {
    await openGallery(page, "?only=maths.tangent-explorer");
    await ready(page, "maths.tangent-explorer");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload();
    await ready(page, "maths.tangent-explorer");
    await page.getByTestId("h-slider").fill("0.7");
    await page.waitForTimeout(3500); // the event is sent after a short quiet period
    const urls = await page.evaluate(async () => {
      const out: string[] = [];
      for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) out.push(new URL(r.url).pathname);
      return out;
    });
    expect(urls.filter((u) => u.startsWith("/api/") && !/\/(concepts|chapters|subjects)\//.test(u))).toEqual([]);
    expect(urls.some((u) => u.includes("/visuals/blocks") || u.includes("/events"))).toBe(false);
  });
});
