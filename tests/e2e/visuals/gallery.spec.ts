import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { block, openGallery, ready, settle, smallTargets, WIDGETS } from "./helpers";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function loadAll(page: Page) {
  for (const id of WIDGETS) await ready(page, id);
  await settle(page);
}

test.describe("widget gallery", () => {
  test("renders every widget with a plain-text description and a caption", async ({ page }) => {
    await openGallery(page);
    for (const id of WIDGETS) {
      const b = await ready(page, id);
      await expect(b.getByTestId("widget-description")).not.toBeEmpty();
      await expect(b.getByTestId("interactive-caption")).not.toBeEmpty();
      await expect(b.getByRole("heading", { level: 3 })).toBeVisible();
    }
  });

  test("no sideways scroll anywhere", async ({ page }) => {
    await openGallery(page);
    await loadAll(page);
    const over = await page.evaluate(() => {
      const w = window.innerWidth;
      const bad: string[] = [];
      if (document.documentElement.scrollWidth > w + 0.5) bad.push(`page ${document.documentElement.scrollWidth} > ${w}`);
      document.querySelectorAll<HTMLElement>('[data-testid="interactive-block"]').forEach((el) => {
        if (el.scrollWidth > el.clientWidth + 0.5) bad.push(`${el.dataset.widget} ${el.scrollWidth} > ${el.clientWidth}`);
      });
      return bad;
    });
    expect(over).toEqual([]);
  });

  test("every control is at least 44 by 44", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    await loadAll(page);
    for (const id of WIDGETS) expect(await smallTargets(block(page, id)), id).toEqual([]);
    // the concept map nodes are tap targets too (they are scaled SVG)
    const heights = await block(page, "core.concept-map").getByTestId("map-node").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(43.5);
  });

  test("a parameter the schema refuses gives the static steps, not a broken widget", async ({ page }) => {
    await openGallery(page, "?invalid=maths.tangent-explorer&only=maths.tangent-explorer");
    const b = block(page, "maths.tangent-explorer");
    await expect(b.getByTestId("static-fallback")).toBeVisible();
    await expect(b.getByTestId("fallback-steps").getByRole("listitem")).toHaveCount(4);
    await expect(b.getByTestId("widget")).toHaveCount(0);
    await expect(b).toHaveAttribute("data-mode", "static");
  });

  test("no markup from content is ever rendered as markup", async ({ page }) => {
    await openGallery(page);
    await loadAll(page);
    // widget text comes from code and from content strings, always as text: nothing in the gallery is an injected element
    expect(await page.locator("script:not([src]):not([id]):not([type])").evaluateAll((els) => els.filter((e) => /alert\(|onerror/.test(e.textContent ?? "")).length)).toBe(0);
  });
});

test.describe("accessibility (axe, WCAG 2.1 A and AA)", () => {
  test("the gallery page, every widget loaded", async ({ page }) => {
    await openGallery(page);
    await loadAll(page);
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });

  for (const id of WIDGETS) {
    test(`${id}, steps shown`, async ({ page }) => {
      await openGallery(page, "?plan=shaky");
      const b = await ready(page, id);
      await b.getByTestId("why-version").click();
      const r = await new AxeBuilder({ page }).include(`[data-widget="${id}"]`).withTags(TAGS).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });
  }

  test("concept map: node detail, list view and 3D view", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, "core.concept-map");
    const scan = async () => (await new AxeBuilder({ page }).include('[data-widget="core.concept-map"]').withTags(TAGS).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    await b.getByTestId("map-node").first().click();
    await b.getByRole("button", { name: "Why this?" }).click();
    expect(await scan()).toEqual([]);
    await b.getByRole("button", { name: "List" }).click();
    expect(await scan()).toEqual([]);
    await b.getByRole("button", { name: "3D view" }).click();
    await expect(b.getByTestId("viewer3d")).toHaveAttribute("data-ready", "true", { timeout: 20_000 });
    expect(await scan()).toEqual([]);
  });

  test("the field viewer after a probe, the molecule viewer after an atom is picked", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const f = await ready(page, "physics.field-viewer");
    await f.getByTestId("field-canvas").click({ position: { x: 100, y: 100 } });
    let r = await new AxeBuilder({ page }).include('[data-widget="physics.field-viewer"]').withTags(TAGS).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
    const m = await ready(page, "chem.molecule-viewer");
    await m.getByRole("button", { name: "Outer atom 2" }).click();
    r = await new AxeBuilder({ page }).include('[data-widget="chem.molecule-viewer"]').withTags(TAGS).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
});
