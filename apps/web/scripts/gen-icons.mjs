// Renders the app icons with Playwright (already a dev dependency). Output is committed.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(out, { recursive: true });

// Black square, white open book mark. Maskable keeps the mark inside the central 60 percent.
const svg = (size, inset) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
<rect width="100" height="100" rx="${inset ? 0 : 22}" fill="#000"/>
<g transform="translate(50 50) scale(${inset ? 0.62 : 0.8}) translate(-50 -50)" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
<path d="M50 30 C40 22 26 22 16 26 V74 C26 70 40 70 50 78 C60 70 74 70 84 74 V26 C74 22 60 22 50 30 Z"/>
<path d="M50 30 V78"/>
</g></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, inset] of [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size, inset)}</body>`);
  await page.screenshot({ path: join(out, name), omitBackground: false });
}
await browser.close();
console.log("icons written to", out);
