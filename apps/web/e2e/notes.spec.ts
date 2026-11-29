import { expect, test } from "@playwright/test";

/* The three rebuilt notes books (notes-src/build.mjs), each at 390 x 780. */
const BOOKS = [
  { file: "electrostatics", pages: 6, title: "Electrostatics" },
  { file: "magnetism", pages: 15, title: "Magnetism and Matter" },
  { file: "newton-laws", pages: 4, title: "Resultant of Two Forces" },
];
const THREE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";

test.use({ viewport: { width: 390, height: 780 } });
test.beforeEach(async ({ page }) => {
  await page.route(THREE_CDN, (r) => r.fulfill({ path: "public/notes/magnetism/three.min.js", contentType: "text/javascript" }));
});

for (const b of BOOKS) {
  test(`${b.file}: every page fits 390 px, figures not cropped, views and page turns work`, async ({ page }) => {
    test.setTimeout(90_000); // every page × every figure × four views
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`/notes/${b.file}.html`);
    await expect(page.locator(".page.show h1")).toHaveText(b.title);
    await expect(page.locator("#bt")).toHaveText(`1 / ${b.pages}`);

    for (let i = 1; i <= b.pages; i++) {
      await page.goto(`/notes/${b.file}.html#page${i}`);
      const pg = page.locator(".page.show");
      await expect(page.locator("#bt")).toHaveText(`${i} / ${b.pages}`);
      // No horizontal scroll on the page.
      const [sw, cw] = await pg.evaluate((el) => [el.scrollWidth, el.clientWidth]);
      expect(sw, `page ${i} scrolls sideways`).toBeLessThanOrEqual(cw);
      // Each figure lies inside the page width and has a drawn canvas.
      const figs = pg.locator(".fig");
      // The ⋮ menu switches every figure on the page (flat views are labelled; 3D shows the rotate hint).
      if (await figs.count()) {
        for (const [name, hint] of [["Front", /^Front view/], ["Top", /^Top view/], ["Side", /^Side view/], ["3D", /drag to rotate/]] as const) {
          await page.getByRole("button", { name: "Menu" }).click();
          await page.getByRole("group", { name: "Figure view" }).getByRole("button", { name, exact: true }).click();
          await expect(page.getByRole("group", { name: "Figure view" }).getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
          for (let k = 0; k < (await figs.count()); k++) await expect(figs.nth(k).locator(".vb")).toHaveText(hint);
          await page.keyboard.press("Escape");
        }
      }
      for (let k = 0; k < (await figs.count()); k++) {
        const fig = figs.nth(k);
        await fig.scrollIntoViewIfNeeded();
        const box = (await fig.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        await expect(fig.locator(".cv canvas")).toBeVisible();
        // Double-tap switches 3D -> last flat view (Side) -> 3D.
        await fig.locator(".cv").dblclick({ position: { x: 60, y: 120 } });
        await expect(fig.locator(".vb")).toHaveText(/^Side view/);
        await fig.locator(".cv").dblclick({ position: { x: 60, y: 120 } });
        await expect(fig.locator(".vb")).toHaveText(/drag to rotate/);
      }
    }

    // No bottom bar: the book fills the screen; the ⋮ menu holds page turning, contents and sound (off at first).
    await page.goto(`/notes/${b.file}.html#page1`);
    expect(await page.locator(".page.show").evaluate((el) => Math.round(el.getBoundingClientRect().bottom))).toBe(page.viewportSize()!.height);
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();

    // Page turns: next button, slider, drag (page curl follows the finger), tap on the page edge.
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.locator("#bt")).toHaveText(`2 / ${b.pages}`);
    await page.locator("#bg").fill(String(b.pages));
    await page.locator("#bg").dispatchEvent("change");
    await expect(page.locator("#bt")).toHaveText(`${b.pages} / ${b.pages}`);
    await page.keyboard.press("Escape");
    await page.goto(`/notes/${b.file}.html#page1`);
    await expect(page.locator("#bt")).toHaveText(`1 / ${b.pages}`);
    await page.mouse.move(360, 200); await page.mouse.down();
    await page.mouse.move(40, 200, { steps: 12 }); await page.mouse.up();
    await expect(page.locator("#bt")).toHaveText(`2 / ${b.pages}`);
    await page.waitForTimeout(700); // let the curl finish before the next gesture
    await page.mouse.click(382, 150); // tap on the right page edge, beside the title (the ⋮ button is above, figures are lower)
    await expect(page.locator("#bt")).toHaveText(`3 / ${b.pages}`);

    expect(errors, errors.join("\n")).toEqual([]);
  });
}
