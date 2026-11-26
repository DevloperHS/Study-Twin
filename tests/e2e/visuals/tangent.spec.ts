import { expect, test } from "@playwright/test";
import { openGallery, ready } from "./helpers";

const ID = "maths.tangent-explorer";

// The expected numbers are computed here, independently of the widget, from the same exact formulas.
const secant = (f: (x: number) => number, x: number, h: number) => (f(x + h) - f(x)) / h;

test.describe("tangent explorer", () => {
  test("dragging the h slider changes the displayed slope to the exact computed value", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    // sample: y = x², point x = 1
    await expect(b.getByTestId("x-slider-value")).toHaveText("1.00");
    for (const h of [1, 0.5, 0.1, 0.01]) {
      await b.getByTestId("h-slider").fill(String(h));
      await expect(b.getByTestId("secant-slope")).toHaveText(secant((x) => x * x, 1, h).toFixed(4));
    }
    await expect(b.getByTestId("tangent-slope")).toHaveText("2.0000");
  });

  test("secant becomes tangent: halving h moves the secant slope toward the derivative", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const slope = async () => Number(await b.getByTestId("secant-slope").textContent());
    const first = await slope(); // h = 1
    expect(first).toBe(3);
    let prev = first;
    for (let i = 0; i < 4; i++) {
      await b.getByRole("button", { name: "Halve h" }).click();
      const s = await slope();
      expect(s).toBeLessThan(prev);
      expect(s).toBeGreaterThan(2);
      prev = s;
    }
    await expect(b.getByTestId("h-slider-value")).toHaveText("0.0625".slice(0, 4)); // 1 → .5 → .25 → .13 → .06
  });

  test("the derivative curve is drawn live under the function and marks the slope", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await expect(b.getByTestId("derivative-svg").locator("path.curve")).toHaveCount(1);
    const marker = b.getByTestId("derivative-marker");
    const before = await marker.getAttribute("data-slope");
    await b.getByTestId("x-slider").fill("2");
    expect(await marker.getAttribute("data-slope")).not.toBe(before);
    expect(Number(await marker.getAttribute("data-slope"))).toBeCloseTo(secant((x) => x * x, 2, 1), 3);
  });

  test("each whitelisted function uses its exact derivative", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const cases: [string, (x: number) => number][] = [
      ["x³", (x) => 3 * x * x],
      ["sin x", Math.cos],
      ["eˣ", Math.exp],
      ["ln x", (x) => 1 / x],
      ["x²", (x) => 2 * x],
    ];
    for (const [name, d] of cases) {
      await b.getByRole("button", { name, exact: true }).click();
      const x = Number(await b.getByTestId("x-slider").inputValue());
      await expect(b.getByTestId("tangent-slope")).toHaveText(d(x).toFixed(4));
    }
  });

  test("drag the point on the plot to move it", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const svg = b.getByTestId("function-svg");
    const pt = (await b.getByTestId("drag-point").boundingBox())!;
    await page.mouse.move(pt.x + pt.width / 2, pt.y + pt.height / 2);
    await page.mouse.down();
    await page.mouse.move(pt.x + pt.width / 2 + 60, pt.y + pt.height / 2, { steps: 6 });
    await page.mouse.up();
    expect(Number(await b.getByTestId("x-slider").inputValue())).toBeGreaterThan(1.3);
    expect(await svg.isVisible()).toBe(true);
  });

  test("keyboard only: tab to the sliders and change them with the arrow keys", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByTestId("h-slider").focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(b.getByTestId("h-slider-value")).toHaveText("0.98");
    await b.getByTestId("x-slider").focus();
    await page.keyboard.press("ArrowRight");
    await expect(b.getByTestId("x-slider-value")).toHaveText("1.05");
    const steps = b.getByRole("button", { name: "Show the steps" });
    await steps.focus();
    await page.keyboard.press("Enter");
    await expect(b.getByTestId("steps")).toContainText("Secant slope");
  });

  test("personalised: a Shaky plan shows the steps and says why", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await expect(b.getByTestId("steps")).toBeVisible();
    await b.getByTestId("why-version").click();
    await expect(b.getByTestId("plan-reason")).toContainText("mixed");
    // the student can still turn the steps off
    await b.getByRole("button", { name: "Show the steps" }).click();
    await expect(b.getByTestId("steps")).toHaveCount(0);
  });

  test("a starting case from the plan (a belief the answers may point to) starts at x = -1 with a wide gap h = 1.5", async ({ page }) => {
    await openGallery(page, "?plan=expose");
    const b = await ready(page, ID);
    await expect(b.getByTestId("x-slider-value")).toHaveText("-1.00");
    await expect(b.getByTestId("h-slider-value")).toHaveText("1.50");
    await expect(b.getByTestId("secant-slope")).toHaveText(secant((x) => x * x, -1, 1.5).toFixed(4));
    await b.getByTestId("why-version").click();
    await expect(b.getByTestId("plan-reason")).toContainText("may point to a slip");
  });

  test("reports interactions as widget_interacted signals", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const req = page.waitForRequest((r) => r.url().includes("/api/v1/events") && (r.postData() ?? "").includes("widget_interacted"), { timeout: 15_000 });
    await b.getByTestId("h-slider").fill("0.5");
    const body = JSON.parse((await req).postData()!);
    expect(body.events[0].details).toMatchObject({ widget: ID, action: "changed_param" });
    expect(body.events[0].details.count).toBeGreaterThanOrEqual(1);
  });
});
