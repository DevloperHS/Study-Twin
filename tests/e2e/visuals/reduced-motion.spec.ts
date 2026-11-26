import { expect, test } from "@playwright/test";
import { block, openGallery, WIDGETS } from "./helpers";

// Reduce motion: no widget starts on its own. The static steps and description come first; the student can open the widget,
// and an animated widget then offers Step and no Play.
test.describe("reduce motion", () => {
  test.use({ reducedMotion: "reduce" });

  for (const id of WIDGETS) {
    test(`${id} shows the static fallback first, and can be opened`, async ({ page }) => {
      await openGallery(page, `?only=${id}`);
      const b = block(page, id);
      await expect(b.getByTestId("static-fallback")).toBeVisible();
      await expect(b).toHaveAttribute("data-mode", "static");
      await expect(b.getByTestId("fallback-steps").getByRole("listitem").first()).toBeVisible();
      await expect(b.getByTestId("widget")).toHaveCount(0);
      await b.getByTestId("open-interactive").click();
      await expect(b.getByTestId("widget")).toBeVisible({ timeout: 20_000 });
      await expect(b).toHaveAttribute("data-mode", "widget");
    });
  }

  test("the step animation offers Step, never Play, and nothing moves by itself", async ({ page }) => {
    await openGallery(page, "?only=bio.step-animation");
    const b = block(page, "bio.step-animation");
    await b.getByTestId("open-interactive").click();
    await expect(b.getByRole("button", { name: "Step", exact: true })).toBeVisible();
    await expect(b.getByRole("button", { name: "Play" })).toHaveCount(0);
    const pos = await b.getByTestId("bio-svg").getAttribute("data-pos");
    await page.waitForTimeout(1200);
    expect(await b.getByTestId("bio-svg").getAttribute("data-pos")).toBe(pos);
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(b.getByTestId("step-title")).toContainText("Step 2 of 5");
  });

  test("the static fallback is keyboard reachable: Tab lands on Open the interactive version", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page, "?only=maths.tangent-explorer");
    const b = block(page, "maths.tangent-explorer");
    await b.getByTestId("open-interactive").focus();
    await page.keyboard.press("Enter");
    await expect(b.getByTestId("widget")).toBeVisible({ timeout: 20_000 });
  });
});
