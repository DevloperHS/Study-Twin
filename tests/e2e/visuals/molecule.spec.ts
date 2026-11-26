import { expect, test } from "@playwright/test";
import { openGallery, ready } from "./helpers";

const ID = "chem.molecule-viewer";

test.describe("molecule viewer", () => {
  test("loads three.js on demand, draws the molecule and says which hybridisation it shows", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await expect(b.getByTestId("viewer3d")).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    await expect(b.getByTestId("molecule-summary")).toContainText("Tetrahedral");
    await expect(b.getByTestId("molecule-summary")).toContainText("sp3");
    await expect(b.getByTestId("atom-list").getByRole("listitem")).toHaveCount(5);
  });

  test("rotate by drag: the orientation changes, and Reset view puts it back", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const v = b.getByTestId("viewer3d");
    await expect(v).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    const q0 = await v.getAttribute("data-quat");
    const box = (await v.boundingBox())!;
    await page.mouse.move(box.x + 60, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + 140, { steps: 8 });
    await page.mouse.up();
    expect(Number(await v.getAttribute("data-yaw"))).toBeGreaterThan(40);
    expect(Number(await v.getAttribute("data-pitch"))).toBeGreaterThan(5);
    expect(await v.getAttribute("data-quat")).not.toBe(q0);
    await b.getByRole("button", { name: "Reset view" }).click();
    expect(await v.getAttribute("data-quat")).toBe(q0);
    expect(await v.getAttribute("data-yaw")).toBe("0");
  });

  test("rotate a full 360 degrees with the arrow keys and come back to the start", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page);
    const b = await ready(page, ID);
    const v = b.getByTestId("viewer3d");
    await expect(v).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    const q0 = await v.getAttribute("data-quat");
    await v.focus();
    for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
    expect(Number(await v.getAttribute("data-yaw"))).toBe(-180);
    expect(await v.getAttribute("data-quat")).not.toBe(q0);
    for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowLeft");
    expect(Number(await v.getAttribute("data-yaw"))).toBe(-360);
    expect(await v.getAttribute("data-quat")).toBe(q0);
    await page.keyboard.press("ArrowDown");
    expect(Number(await v.getAttribute("data-pitch"))).toBe(15);
  });

  test("tap an atom to read its hybridisation note", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const v = b.getByTestId("viewer3d");
    await expect(v).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    await v.click({ position: { x: (await v.boundingBox())!.width / 2, y: 128 } });
    await expect(b.getByTestId("atom-note")).toContainText("sp3 hybridised");
    await expect(b.getByTestId("atom-note")).toContainText("109.5");
  });

  test("the atom list does the same without the picture", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByRole("button", { name: "Outer atom 2" }).click();
    await expect(b.getByTestId("atom-note")).toContainText("Outer atom 2");
    await b.getByRole("button", { name: "Central atom" }).click();
    await expect(b.getByTestId("atom-note")).toContainText("Central atom");
  });

  test("other shapes: octahedral has six outer atoms and is sp3d2", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByRole("group", { name: "Shape" }).getByRole("button", { name: "Octahedral" }).click();
    await expect(b.getByTestId("atom-list").getByRole("listitem")).toHaveCount(7);
    await b.getByRole("button", { name: "Central atom" }).click();
    await expect(b.getByTestId("atom-note")).toContainText("sp3d2");
    await b.getByRole("group", { name: "Shape" }).getByRole("button", { name: "Square planar" }).click();
    await b.getByRole("button", { name: "Central atom" }).click();
    await expect(b.getByTestId("atom-note")).toContainText("dsp2");
  });

  test("a Shaky plan shows the steps and opens on the central atom", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await expect(b.getByTestId("steps")).toContainText("4 outer atoms");
    await expect(b.getByTestId("atom-note")).toContainText("Central atom");
  });

  test("without WebGL the list and the notes still work", async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (/webgl/i.test(type)) return null;
        return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
      } as typeof orig;
    });
    await openGallery(page);
    const b = await ready(page, ID);
    await expect(b.getByTestId("webgl-missing")).toBeVisible({ timeout: 20_000 });
    await b.getByRole("button", { name: "Central atom" }).click();
    await expect(b.getByTestId("atom-note")).toContainText("sp3 hybridised");
  });
});
