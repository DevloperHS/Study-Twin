import { expect, test } from "@playwright/test";
import { openGallery, ready } from "./helpers";

const ID = "bio.step-animation";

test.describe("bio step animation", () => {
  test("play moves the animation on, pause holds it", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const svg = b.getByTestId("bio-svg");
    await b.getByRole("button", { name: "Speed 2" }).click();
    await b.getByRole("button", { name: "Play" }).click();
    await expect(svg).toHaveAttribute("data-playing", "true");
    await expect.poll(async () => Number(await svg.getAttribute("data-pos"))).toBeGreaterThan(0.5);
    await b.getByRole("button", { name: "Pause" }).click();
    await expect(svg).toHaveAttribute("data-playing", "false");
    const held = await svg.getAttribute("data-pos");
    await page.waitForTimeout(600);
    expect(await svg.getAttribute("data-pos")).toBe(held);
  });

  test("Step goes through replication: unwind, primers, new strands, sealed", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const svg = b.getByTestId("bio-svg");
    await expect(b.getByTestId("step-title")).toHaveText("Step 1 of 5: The DNA double helix");
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 2 of 5: Helicase unwinds the strands");
    await expect(svg).toHaveAttribute("data-open", "8");
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(svg).toHaveAttribute("data-primed", "true");
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(svg).toHaveAttribute("data-added", "8");
    await expect(b.getByTestId("step-text")).toContainText("DNA polymerase");
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(svg).toHaveAttribute("data-sealed", "true");
    await expect(b.getByRole("button", { name: "Step", exact: true })).toBeDisabled();
    await b.getByRole("button", { name: "Back" }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 4 of 5: DNA polymerase builds new strands");
    await b.getByRole("button", { name: "Restart" }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 1 of 5: The DNA double helix");
    await expect(svg).toHaveAttribute("data-open", "0");
  });

  test("playing at 2x reaches the end and stops by itself", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const svg = b.getByTestId("bio-svg");
    await b.getByRole("button", { name: "Speed 2" }).click();
    await expect(b.getByRole("button", { name: "Speed 2" })).toHaveAttribute("aria-pressed", "true");
    await b.getByRole("button", { name: "Play" }).click();
    await expect(svg).toHaveAttribute("data-finished", "true", { timeout: 15_000 });
    await expect(svg).toHaveAttribute("data-playing", "false");
  });

  test("transcription and cutting and joining use their own step lists", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByRole("group", { name: "Process" }).getByRole("button", { name: "Transcription" }).click();
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 3 of 5: mRNA is built");
    await expect(b.getByTestId("bio-svg")).toHaveAttribute("data-rna", "8");
    await b.getByRole("group", { name: "Process" }).getByRole("button", { name: "Cutting and joining" }).click();
    for (let i = 0; i < 2; i++) await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 3 of 5: The enzyme cuts: sticky ends");
    await expect(b.getByTestId("bio-svg")).toHaveAttribute("data-cut", "true");
    for (let i = 0; i < 2; i++) await b.getByRole("button", { name: "Step", exact: true }).click();
    await expect(b.getByTestId("bio-svg")).toHaveAttribute("data-joined", "true");
  });

  test("keyboard only: tab to Step and press Enter", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByRole("button", { name: "Step", exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(b.getByTestId("step-title")).toHaveText("Step 3 of 5: Primase adds primers");
  });

  test("a Shaky plan starts slower, at step 2, with the steps listed", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await expect(b.getByRole("button", { name: "Speed 0.5" })).toHaveAttribute("aria-pressed", "true");
    await expect(b.getByTestId("step-title")).toHaveText("Step 2 of 5: Helicase unwinds the strands");
    await expect(b.getByTestId("steps")).toContainText("Ligase joins the pieces");
    // the student can still change the speed
    await b.getByRole("button", { name: "Speed 1.5" }).click();
    await expect(b.getByRole("button", { name: "Speed 1.5" })).toHaveAttribute("aria-pressed", "true");
  });

  test("Reduce motion: the static steps show first; opening the widget gives Step and no Play", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGallery(page);
    const block = page.locator(`[data-testid="interactive-block"][data-widget="${ID}"]`);
    await block.scrollIntoViewIfNeeded();
    await expect(block.getByTestId("static-fallback")).toBeVisible();
    await expect(block.getByTestId("fallback-steps").getByRole("listitem")).toHaveCount(4);
    await block.getByTestId("open-interactive").click();
    await expect(block.getByRole("button", { name: "Step", exact: true })).toBeVisible();
    await expect(block.getByRole("button", { name: "Play" })).toHaveCount(0);
    await block.getByRole("button", { name: "Step", exact: true }).click();
    await expect(block.getByTestId("bio-svg")).toHaveAttribute("data-playing", "false");
    await page.waitForTimeout(500);
    await expect(block.getByTestId("step-title")).toHaveText("Step 2 of 5: Helicase unwinds the strands");
  });
});
