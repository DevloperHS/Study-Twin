import { defineConfig, devices } from "@playwright/test";

// The real stack for the visuals: real Postgres (throwaway), the real API with interactive content imported by the real importer,
// and the production build of the web app. Run:  npx playwright test -c ../../tests/e2e/visuals/real/playwright.real.config.ts
const WEB_PORT = 3125;
const API_PORT = 8124;
const webgl = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] };

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.real\.ts/, // named .real.ts so the main suite and the visuals suite do not pick them up
  outputDir: "../../../../apps/web/test-results",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalTeardown: "./teardown.ts",
  use: { baseURL: `http://127.0.0.1:${WEB_PORT}`, trace: "retain-on-failure", serviceWorkers: "allow", launchOptions: webgl },
  webServer: [
    {
      command: "uv run --frozen python ../../tests/e2e/visuals/harness/serve_visuals_api.py",
      cwd: "../../../../apps/api",
      url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
      timeout: 120_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
      env: { E2E_API_PORT: String(API_PORT) },
    },
    {
      command: `npm run build && npx next start -p ${WEB_PORT} -H 127.0.0.1`,
      cwd: "../../../../apps/web",
      url: `http://127.0.0.1:${WEB_PORT}/signin`,
      timeout: 300_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
      env: {
        NEXT_PUBLIC_API_URL: "",
        API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}`,
        NEXT_PUBLIC_SUPABASE_URL: "http://e2e.localhost:54399",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon-key-not-a-real-project",
      },
    },
  ],
  projects: [
    { name: "phone-360", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 800 }, launchOptions: webgl } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, launchOptions: webgl } },
  ],
});
