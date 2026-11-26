import { expect, test, type Locator } from "@playwright/test";
import { openGallery, ready } from "./helpers";

const ID = "physics.field-viewer";

// Independent field calculation for the checks (k = 1): E = sum q (P - C) / r^3
type C = { x: number; y: number; q: number };
const field = (cs: C[], x: number, y: number) =>
  cs.reduce((a, c) => {
    const r = Math.max(0.05, Math.hypot(x - c.x, y - c.y));
    return { ex: a.ex + (c.q * (x - c.x)) / r ** 3, ey: a.ey + (c.q * (y - c.y)) / r ** 3 };
  }, { ex: 0, ey: 0 });
const SAMPLE: C[] = [{ x: -1.5, y: 0, q: 1 }, { x: 1.5, y: 0, q: -1 }];

async function probeNumbers(canvas: Locator) {
  return {
    x: Number(await canvas.getAttribute("data-probe-x")),
    y: Number(await canvas.getAttribute("data-probe-y")),
    mag: Number(await canvas.getAttribute("data-probe-mag")),
  };
}

test.describe("field viewer", () => {
  test("draws field lines and equipotentials, and the equipotentials can be switched off", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const canvas = b.getByTestId("field-canvas");
    expect(Number(await canvas.getAttribute("data-lines"))).toBeGreaterThanOrEqual(8);
    expect(Number(await canvas.getAttribute("data-eq-segments"))).toBeGreaterThan(50);
    await b.getByRole("button", { name: "Equipotentials" }).click();
    expect(Number(await canvas.getAttribute("data-eq-segments"))).toBe(0);
  });

  test("tap to probe: shows the field vector, equal to the computed superposition", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const canvas = b.getByTestId("field-canvas");
    await canvas.click({ position: { x: 120, y: 90 } });
    const p = await probeNumbers(canvas);
    expect(p.mag).toBeGreaterThan(0);
    const e = field(SAMPLE, p.x, p.y);
    expect(p.mag).toBeCloseTo(Math.hypot(e.ex, e.ey), 3);
    await expect(b.getByTestId("probe-readout")).toContainText("Field at");
    await expect(b.getByTestId("probe-readout")).toContainText(Math.hypot(e.ex, e.ey).toFixed(4));
  });

  test("keyboard only: arrows move the probe point and the field is recomputed", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page);
    const b = await ready(page, ID);
    const canvas = b.getByTestId("field-canvas");
    await canvas.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    let p = await probeNumbers(canvas);
    expect(p.x).toBeCloseTo(1, 6);
    expect(p.y).toBeCloseTo(0, 6);
    expect(p.mag).toBeCloseTo(Math.hypot(field(SAMPLE, 1, 0).ex, field(SAMPLE, 1, 0).ey), 3);
    await page.keyboard.press("ArrowUp");
    p = await probeNumbers(canvas);
    expect(p.y).toBeCloseTo(0.25, 6);
  });

  test("move a charge with its sliders: the list and the field follow", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const canvas = b.getByTestId("field-canvas");
    await b.getByTestId("charge-0-x").fill("-0.5");
    await expect(b.getByTestId("charge-list")).toContainText("Charge 1: +1 at (-0.5, 0.0)");
    await canvas.focus();
    await page.keyboard.press("ArrowRight");
    const p = await probeNumbers(canvas);
    const e = field([{ x: -0.5, y: 0, q: 1 }, SAMPLE[1]], p.x, p.y);
    expect(p.mag).toBeCloseTo(Math.hypot(e.ex, e.ey), 3);
  });

  test("drag a charge on the canvas", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const canvas = b.getByTestId("field-canvas");
    const box = (await canvas.boundingBox())!;
    const px = box.x + ((-1.5 + 5) / 10) * box.width;
    const py = box.y + box.height / 2;
    const before = Number(await b.getByTestId("charge-0-x").inputValue());
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.move(px + 40, py + 20, { steps: 6 });
    await page.mouse.up();
    expect(Number(await b.getByTestId("charge-0-x").inputValue())).toBeGreaterThan(before + 0.4);
    expect(Number(await b.getByTestId("charge-0-y").inputValue())).not.toBe(0);
  });

  test("flip a sign, add and remove a charge (1 to 3)", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByRole("button", { name: "Flip sign of charge 2" }).click();
    await expect(b.getByTestId("charge-list")).toContainText("Charge 2: +1");
    await b.getByRole("button", { name: "Add a charge" }).click();
    await expect(b.getByTestId("charge-list").getByRole("listitem")).toHaveCount(3);
    await expect(b.getByRole("button", { name: "Add a charge" })).toBeDisabled();
    await b.getByRole("button", { name: "Remove last charge" }).click();
    await b.getByRole("button", { name: "Remove last charge" }).click();
    await expect(b.getByTestId("charge-list").getByRole("listitem")).toHaveCount(1);
    await expect(b.getByRole("button", { name: "Remove last charge" })).toBeDisabled();
  });

  test("a Shaky plan shows the steps: the contribution of each charge to the probed field", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await b.getByTestId("field-canvas").click({ position: { x: 100, y: 100 } });
    await expect(b.getByTestId("steps")).toContainText("Charge 1");
    await expect(b.getByTestId("steps")).toContainText("Charge 2");
    await expect(b.getByTestId("steps")).toContainText("Total");
  });
});
