import { apiRunTest } from "./assess-api";
import { expect, seededIds, test } from "./fixtures";

// Same budget and throttling as perf.spec.ts (1.6 Mbit/s, 150 ms, CPU 4x slower, phone width 360, production build, real API),
// for the new screens: the topic test question, the diagnosis and the chapter revision set.
const BUDGET = { fcpMs: 2500, lcpMs: 4000, jsKb: 300, cls: 0.1 };

test.describe("performance of the assessment screens on a throttled 4G phone", () => {
  test.use({ serviceWorkers: "block" });
  test.skip(({ browserName }) => browserName !== "chromium", "needs the DevTools protocol");

  for (const screen of ["test", "diagnosis", "revision"] as const) {
    test(`first load of the ${screen} screen is within budget`, async ({ page, context, student }, info) => {
      test.skip(info.project.name !== "phone-360", "measured at the smallest phone only");
      await student.onboard();
      await student.signIn(page);
      const ids = await seededIds(student);
      await apiRunTest(student, [ids.slopeId], false);
      const map = await student.api<{ concepts: { concept_id: string; chapter: string }[] }>("/api/v1/learner/map");
      const chapter = map.json.concepts.find((c) => c.concept_id === ids.slopeId)!.chapter;
      const run = await student.api<{ id: string }>("/api/v1/assessment/tests", { method: "POST", body: { concept_ids: [ids.chainId] } });

      await page.addInitScript(() => {
        const w = window as unknown as { __v: { lcp: number; cls: number } };
        w.__v = { lcp: 0, cls: 0 };
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) w.__v.lcp = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__v.cls += e.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

      const url = screen === "test" ? `/test?run=${run.json.id}` : screen === "diagnosis" ? "/diagnosis" : `/revision?chapter=${encodeURIComponent(chapter)}`;
      await page.goto(url);
      const ready = screen === "test" ? page.getByTestId("question") : screen === "diagnosis" ? page.getByTestId("weak-concept").first() : page.getByRole("heading", { name: "Questions you missed" });
      await expect(ready).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(800);

      const v = await page.evaluate(() => {
        const w = window as unknown as { __v: { lcp: number; cls: number } };
        const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const js = res.filter((r) => r.name.endsWith(".js") || r.initiatorType === "script");
        return {
          fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0,
          lcp: w.__v.lcp,
          cls: w.__v.cls,
          jsKb: Math.round(js.reduce((n, r) => n + (r.encodedBodySize || r.transferSize || 0), 0) / 1024),
        };
      });
      console.log(`PERF ${screen}`, JSON.stringify(v));
      expect(v.fcp).toBeLessThan(BUDGET.fcpMs);
      expect(v.lcp).toBeLessThan(BUDGET.lcpMs);
      expect(v.cls).toBeLessThan(BUDGET.cls);
      expect(v.jsKb).toBeLessThan(BUDGET.jsKb);
    });
  }
});
