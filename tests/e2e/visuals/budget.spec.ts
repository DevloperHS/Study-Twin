import { expect, test, type Page } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { WIDGETS, ready } from "./helpers";

// Bundle budgets (PRD 2.15, 4.10), measured on the production build with real responses, compressed with gzip.
//  - no widget code, no three.js and no d3-force in the first-screen JavaScript of an ordinary screen
//  - each widget at most 60 KB compressed, not counting three.js (which only loads when a 3D view is shown)
//  - the first-screen JavaScript of the gallery shell and of the lesson screen may not grow past the recorded budget
// Raise a number below only on purpose, with the reason in the commit message.
const WIDGET_KB = 60;
// Measured: gallery shell 180.9, lesson 264.6 to 270.9 (262.9 without the lazy interactive block, so it adds about 2; the lesson run varies by
// a few KB with which prefetched chunks arrive before the page is quiet), sign-in 175.7. About 5 percent of headroom. The app's own perf test allows 300.
const FIRST_SCREEN_KB = { "/visuals?only=none": 190, "/lesson": 285, "/signin": 185 };
const THREE_RAW_BYTES = 400 * 1024; // the three.js chunk is far bigger than any widget

test.skip(!!process.env.E2E_DEV, "sizes are measured on the production build");
test.use({ serviceWorkers: "block" });

type Js = { url: string; raw: number; gz: number };

async function collect(page: Page, url: string, wait: () => Promise<unknown>): Promise<Js[]> {
  const pending: Promise<Js | null>[] = [];
  page.on("response", (r) => {
    if (!r.url().includes("/_next/static/") || !r.url().endsWith(".js")) return;
    pending.push(
      r.body().then((b) => ({ url: new URL(r.url()).pathname, raw: b.length, gz: gzipSync(b).length })).catch(() => null),
    );
  });
  await page.goto(url);
  await wait();
  await page.waitForTimeout(500);
  const all = (await Promise.all(pending)).filter((x): x is Js => x !== null);
  return [...new Map(all.map((x) => [x.url, x])).values()];
}
const kb = (js: Js[]) => js.reduce((n, j) => n + j.gz, 0) / 1024;

test.describe("bundle budget", () => {
  test("widgets are not in the first screen, and the first screen stays within its budget", async ({ page, browser }, info) => {
    test.skip(info.project.name !== "phone-360", "measured once");
    const shell = await collect(page, "/visuals?only=none", () => page.getByText("Every interactive widget").waitFor());
    const shellKb = kb(shell);
    console.log("BUDGET first screen /visuals?only=none", shellKb.toFixed(1), "KB gz,", shell.length, "files");
    expect(shellKb).toBeLessThan(FIRST_SCREEN_KB["/visuals?only=none"]);

    // chunks that only a widget needs
    const widgetChunks = new Set<string>();
    for (const id of WIDGETS) {
      const p = await (await browser.newContext({ serviceWorkers: "block", viewport: { width: 360, height: 800 } })).newPage();
      const loaded = await collect(p, `/visuals?only=${id}`, async () => {
        await ready(p, id);
      });
      const own = loaded.filter((j) => !shell.some((s) => s.url === j.url));
      const noThree = own.filter((j) => j.raw < THREE_RAW_BYTES);
      const three = own.filter((j) => j.raw >= THREE_RAW_BYTES);
      console.log(`BUDGET ${id}: ${kb(noThree).toFixed(1)} KB gz own code${three.length ? `, plus ${kb(three).toFixed(0)} KB gz three.js` : ""}`);
      expect(kb(noThree), `${id} exceeds ${WIDGET_KB} KB`).toBeLessThan(WIDGET_KB);
      // three.js only for the widgets whose picture is 3D from the start
      if (id !== "chem.molecule-viewer") expect(three.length, `${id} must not load three.js until a 3D view is asked for`).toBe(0);
      own.forEach((j) => widgetChunks.add(j.url));
      await p.context().close();
    }
    expect(widgetChunks.size).toBeGreaterThan(0);

    for (const screen of ["/lesson", "/signin"] as const) {
      const js = await collect(page, screen, () => page.waitForLoadState("networkidle"));
      console.log("BUDGET first screen", screen, kb(js).toFixed(1), "KB gz,", js.length, "files");
      expect(kb(js)).toBeLessThan(FIRST_SCREEN_KB[screen]);
      expect(js.filter((j) => widgetChunks.has(j.url)).map((j) => j.url), `widget code in the first screen of ${screen}`).toEqual([]);
      expect(js.filter((j) => j.raw >= THREE_RAW_BYTES)).toEqual([]);
    }
  });
});
