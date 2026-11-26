import { expect, type Locator, type Page } from "@playwright/test";

export const WIDGETS = [
  "core.concept-map",
  "maths.tangent-explorer",
  "maths.chain-rule-viewer",
  "physics.field-viewer",
  "chem.molecule-viewer",
  "bio.step-animation",
] as const;

/** Opens the gallery with an optional plan (a real route input: the gallery has no API). */
export async function openGallery(page: Page, query = ""): Promise<void> {
  await page.goto(`/visuals${query}`);
  await expect(page.getByRole("heading", { name: "Widget gallery" })).toBeVisible();
}

/** The block of one widget. The widget itself loads on demand, so wait for its content with `ready`. */
export function block(page: Page, id: string): Locator {
  return page.locator(`[data-testid="interactive-block"][data-widget="${id}"]`);
}

/** Waits until the page height stops changing, so a widget that loads above does not move the one under test. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let still = 0;
        const tick = () => {
          const h = document.documentElement.scrollHeight;
          still = h === last ? still + 1 : 0;
          last = h;
          if (still >= 20) resolve();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );
}

export async function ready(page: Page, id: string): Promise<Locator> {
  const b = block(page, id);
  await b.scrollIntoViewIfNeeded();
  await expect(b.locator('[data-testid="widget"]')).toBeVisible({ timeout: 20_000 });
  await settle(page);
  await b.scrollIntoViewIfNeeded();
  return b;
}

/** Tap targets: every visible button, link, input and select in the locator is at least 44 CSS px high and wide. */
export async function smallTargets(scope: Locator): Promise<string[]> {
  return scope.evaluate((root) => {
    const bad: string[] = [];
    root.querySelectorAll<HTMLElement>("button, a[href], input, select, [role=button]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (el.closest("svg") && el.tagName.toLowerCase() === "g") return;
      if (r.height < 43.5 || r.width < 43.5) bad.push(`${el.tagName} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    return bad;
  });
}
