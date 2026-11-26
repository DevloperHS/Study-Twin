import { expect, test } from "@playwright/test";

// First screen on a throttled 4G phone (PRD 4.10): the same network and CPU settings as the app's own perf test.
// The gallery with one widget stands in for a lesson with one widget: the page must paint fast, and the widget
// (loaded on demand) must be usable soon after. Production build only.
test.use({ serviceWorkers: "block" });
test.skip(!!process.env.E2E_DEV, "timings are measured on the production build");
test.skip(({ browserName }) => browserName !== "chromium", "needs the DevTools protocol");

for (const id of ["core.concept-map", "maths.tangent-explorer", "physics.field-viewer", "bio.step-animation", "chem.molecule-viewer"]) {
  test(`${id}: first paint under 2.5 s and widget usable under 6 s on throttled 4G`, async ({ page, context }, info) => {
    test.skip(info.project.name !== "phone-360", "measured at the smallest phone only");
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const t0 = Date.now();
    await page.goto(`/visuals?only=${id}`);
    await expect(page.getByRole("heading", { name: "Widget gallery" })).toBeVisible();
    const fcp = await page.evaluate(() => new Promise<number>((resolve) => {
      const get = () => performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
      const v = get();
      if (v) return resolve(v);
      new PerformanceObserver((l, o) => { const e = l.getEntriesByName("first-contentful-paint")[0]; if (e) { o.disconnect(); resolve(e.startTime); } }).observe({ type: "paint", buffered: true });
    }));
    await expect(page.locator(`[data-widget="${id}"] [data-testid="widget"]`)).toBeVisible({ timeout: 20_000 });
    const usable = Date.now() - t0;
    await page.waitForTimeout(500);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    console.log(`PERF ${id}: first contentful paint ${Math.round(fcp)} ms, widget usable ${usable} ms, layout shift ${cls.toFixed(3)}`);
    expect(fcp).toBeLessThan(2500);
    expect(usable).toBeLessThan(6000);
    expect(cls).toBeLessThan(0.1);
  });
}
