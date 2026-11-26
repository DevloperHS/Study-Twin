import { expect, seededIds, test } from "./fixtures";

// Performance check (PRD 4.10): the first screen must be usable on a throttled 4G phone.
// Fast-4G-like network (1.6 Mbit/s down, 150 ms round trip) and a 4x slower CPU, through the Chrome DevTools protocol,
// against the production build and the real API. Budgets are loose enough to be stable, tight enough to catch a regression.
const BUDGET = { fcpMs: 2500, lcpMs: 4000, jsKb: 300, cls: 0.1 };

type Vitals = { fcp: number; lcp: number; cls: number; jsKb: number; requests: number };

test.describe("performance on a throttled 4G phone", () => {
  // A first visit: no service worker yet, so sizes are what the network really carries (compressed).
  test.use({ serviceWorkers: "block" });
  test.skip(({ browserName }) => browserName !== "chromium", "needs the DevTools protocol");

  for (const screen of ["home", "lesson"] as const) {
    test(`first load of the ${screen} screen is within budget`, async ({ page, context, student }, info) => {
      test.skip(info.project.name !== "phone-360", "measured at the smallest phone only");
      await student.onboard();
      await student.signIn(page);
      const ids = await seededIds(student);

      await page.addInitScript(() => {
        const w = window as unknown as { __v: { lcp: number; cls: number } };
        w.__v = { lcp: 0, cls: 0 };
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) w.__v.lcp = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources: { node?: Element }[] }[]) {
            if (e.hadRecentInput) continue;
            w.__v.cls += e.value;
            (w.__v as unknown as { src: string[] }).src ??= [];
            (w.__v as unknown as { src: string[] }).src.push(e.value.toFixed(3) + " " + e.sources.map((x) => x.node?.nodeName + "." + ((x.node as HTMLElement | undefined)?.className ?? "").toString().slice(0, 30)).join(","));
          }
        }).observe({ type: "layout-shift", buffered: true });
      });

      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

      await page.goto(screen === "home" ? "/" : `/lesson?c=${ids.chainId}`);
      await expect(screen === "home" ? page.getByRole("heading", { name: "Due today" }) : page.getByTestId("lesson-block").first()).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(800);

      const v: Vitals = await page.evaluate(() => {
        const w = window as unknown as { __v: { lcp: number; cls: number } };
        const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const js = res.filter((r) => r.name.endsWith(".js") || r.initiatorType === "script");
        return {
          fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0,
          lcp: w.__v.lcp,
          cls: w.__v.cls,
          jsKb: Math.round(js.reduce((n, r) => n + (r.encodedBodySize || r.transferSize || 0), 0) / 1024),
          requests: res.length,
        };
      });
      info.annotations.push({ type: "vitals", description: JSON.stringify(v) });
      console.log(`PERF ${screen}`, JSON.stringify(v));
      const top = await page.evaluate(() =>
        (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
          .filter((r) => r.name.endsWith(".js"))
          .map((r) => `${r.name.split("/").pop()} ${Math.round(r.encodedBodySize / 1024)}KB ${r.initiatorType}`)
          .slice(0, 40),
      );
      console.log("SHIFTS", JSON.stringify(await page.evaluate(() => (window as unknown as { __v: { src?: string[] } }).__v.src)));
      console.log("JS", top.join(" | "));
      expect(v.fcp).toBeGreaterThan(0);
      expect(v.fcp).toBeLessThan(BUDGET.fcpMs);
      expect(v.lcp).toBeLessThan(BUDGET.lcpMs);
      expect(v.cls).toBeLessThan(BUDGET.cls);
      expect(v.jsKb).toBeLessThan(BUDGET.jsKb);
    });
  }
});
