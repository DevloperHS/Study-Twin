import { defineConfig, devices } from "@playwright/test";

// The visuals tests need only the real production build of the web app (the gallery at /visuals needs no API).
// E2E_DEV=1 uses `next dev` for quick red/green loops; the final run uses the production build.
const PORT = 3124;
const dev = !!process.env.E2E_DEV;

const webgl = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] };

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.ts/,
  // the real-stack tests (real/*.real.ts) have their own config
  outputDir: "../../../apps/web/test-results",
  fullyParallel: true,
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure", serviceWorkers: "allow", launchOptions: webgl },
  webServer: {
    command: dev ? `npx next dev -p ${PORT} -H 127.0.0.1` : `npm run build && npx next start -p ${PORT} -H 127.0.0.1`,
    cwd: "../../../apps/web",
    url: `http://127.0.0.1:${PORT}/signin`,
    timeout: 300_000,
    reuseExistingServer: !!process.env.E2E_REUSE,
    env: {
      NEXT_PUBLIC_API_URL: "",
      API_INTERNAL_URL: "http://127.0.0.1:8123",
      NEXT_PUBLIC_SUPABASE_URL: "http://e2e.localhost:54399",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon-key-not-a-real-project",
    },
  },
  projects: [
    { name: "phone-360", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 800 }, launchOptions: webgl } },
    { name: "phone-390", use: { ...devices["iPhone 14"], viewport: { width: 390, height: 844 }, defaultBrowserType: "chromium", launchOptions: webgl } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, launchOptions: webgl } },
  ],
});
