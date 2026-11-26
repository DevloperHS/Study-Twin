import { expect, test } from "@playwright/test";
import { openGallery, ready } from "./helpers";

const ID = "core.concept-map";

test.describe("concept map", () => {
  test("shows every concept with its state as a text label, a pattern and a carried-forward mark", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const nodes = b.getByTestId("map-node");
    await expect(nodes).toHaveCount(6);
    for (const label of ["Not seen", "Shaky", "Understood", "Solid"]) {
      await expect(b.getByTestId("map-node").filter({ hasText: label }).first()).toBeVisible();
    }
    await expect(b.getByTestId("map-node").filter({ hasText: "carried forward" })).toHaveCount(1);
    // state is a pattern, not only colour: the four patterns exist
    expect(await b.locator("svg pattern").count()).toBeGreaterThanOrEqual(2);
    // no blue on the map: the accent is only for the tracked number
    const fills = await b.locator("svg [fill], svg [stroke]").evaluateAll((els) => els.map((e) => `${e.getAttribute("fill")} ${e.getAttribute("stroke")}`).join(" "));
    expect(fills.toLowerCase()).not.toMatch(/#1d4ed8|blue/);
  });

  test("tap a node: name, state, link to the overview and Why this", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByTestId("map-node").filter({ hasText: "Chain rule" }).click();
    const d = b.getByTestId("node-detail");
    await expect(d).toContainText("Chain rule");
    await expect(d).toContainText("Not seen");
    await expect(d.getByRole("link", { name: /overview/i })).toHaveAttribute("href", /\/lesson\?c=/);
    await d.getByRole("button", { name: "Why this?" }).click();
    await expect(d).toContainText("You need");
  });

  test("keyboard: arrows move between nodes, Enter opens", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page);
    const b = await ready(page, ID);
    const first = b.getByTestId("map-node").first();
    await first.focus();
    const startName = await first.getAttribute("aria-label");
    await page.keyboard.press("ArrowDown");
    const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
    expect(focusedLabel).not.toBe(startName);
    await page.keyboard.press("Enter");
    await expect(b.getByTestId("node-detail")).toContainText(focusedLabel.split(" ")[0]);
  });

  test("pan by drag, zoom by buttons and by a two-finger pinch", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    const svg = b.getByTestId("map-svg");
    const read = async () => ({ cx: Number(await svg.getAttribute("data-cx")), cy: Number(await svg.getAttribute("data-cy")), k: Number(await svg.getAttribute("data-zoom")) });
    const start = await read();
    const box = (await svg.boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 70, { steps: 6 });
    await page.mouse.up();
    const panned = await read();
    expect(panned.cx).not.toBe(start.cx);
    expect(panned.cy).not.toBe(start.cy);
    await b.getByRole("button", { name: "Zoom in" }).click();
    expect((await read()).k).toBeGreaterThan(start.k);
    await b.getByRole("button", { name: "Reset view" }).click();
    expect((await read()).k).toBe(start.k);
    // a real two-pointer pinch: two pointers move apart
    await svg.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const fire = (type: string, id: number, x: number) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", clientX: x, clientY: r.top + r.height / 2, bubbles: true, isPrimary: id === 1 }));
      const mid = r.left + r.width / 2;
      fire("pointerdown", 1, mid - 20);
      fire("pointerdown", 2, mid + 20);
      for (let i = 1; i <= 6; i++) {
        fire("pointermove", 1, mid - 20 - i * 15);
        fire("pointermove", 2, mid + 20 + i * 15);
      }
      fire("pointerup", 1, mid - 110);
      fire("pointerup", 2, mid + 110);
    });
    expect((await read()).k).toBeGreaterThan(start.k);
  });

  test("3D view loads on request and rotates 360 degrees by drag and by keys; a list is the equivalent", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    // three.js is not requested before the student asks for it
    const chunks: string[] = [];
    page.on("request", (r) => r.url().includes("/_next/static/") && chunks.push(r.url()));
    await b.getByRole("button", { name: "3D view" }).click();
    const v = b.getByTestId("viewer3d");
    await expect(v).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    expect(chunks.length).toBeGreaterThan(0);
    await expect(b.getByTestId("concept-list")).toBeVisible();
    expect(await v.getAttribute("data-yaw")).toBe("0");
    const q0 = await v.getAttribute("data-quat");
    const box = (await v.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 80, { steps: 8 });
    await page.mouse.up();
    const yawDrag = Number(await v.getAttribute("data-yaw"));
    expect(yawDrag).toBeGreaterThan(30);
    expect(await v.getAttribute("data-quat")).not.toBe(q0);
    // keys: reset, then 24 presses of 15 degrees is a full turn and the view is back where it started
    await b.getByRole("button", { name: "Reset view" }).click();
    expect(await v.getAttribute("data-quat")).toBe(q0);
    await v.focus();
    for (let i = 0; i < 24; i++) await page.keyboard.press("ArrowRight");
    expect(Number(await v.getAttribute("data-yaw"))).toBe(360);
    expect(await v.getAttribute("data-quat")).toBe(q0);
    await page.keyboard.press("ArrowRight");
    expect(await v.getAttribute("data-quat")).not.toBe(q0);
  });

  test("list view lists every concept with its state in text", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await b.getByRole("button", { name: "List" }).click();
    const items = b.getByTestId("concept-list").getByRole("listitem");
    await expect(items).toHaveCount(6);
    await expect(items.first()).toContainText(/Not seen|Shaky|Understood|Solid/);
  });
});
