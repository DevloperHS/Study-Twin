import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 3123;
const API_PORT = 8123;
export const JWT_SECRET = "e2e-secret-which-is-long-enough-for-hs256";

// Real stack: throwaway Postgres database + real FastAPI app (uvicorn) + the production build of this app.
export default defineConfig({
  testDir: "../../tests/e2e",
  testMatch: /.*\.spec\.ts/,
  outputDir: "./test-results",
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  globalTeardown: "../../tests/e2e/global-teardown.ts",
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: "retain-on-failure",
    serviceWorkers: "allow",
  },
  webServer: [
    {
      command: "uv run --frozen python ../../tests/e2e/harness/serve_api.py",
      cwd: "../api",
      url: `http://127.0.0.1:${API_PORT}/api/v1/health`,
      timeout: 120_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
      env: { E2E_API_PORT: String(API_PORT), E2E_JWT_SECRET: JWT_SECRET },
    },
    {
      command: `npm run build && npx next start -p ${WEB_PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${WEB_PORT}/signin`,
      timeout: 300_000,
      reuseExistingServer: !!process.env.E2E_REUSE,
      env: {
        NEXT_PUBLIC_API_URL: "",
        API_INTERNAL_URL: `http://127.0.0.1:${API_PORT}`,
        // A real-looking, unreachable project: the sign-in screen is configured, but the tests never call it.
        NEXT_PUBLIC_SUPABASE_URL: "http://e2e.localhost:54399",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon-key-not-a-real-project",
      },
    },
  ],
  projects: [
    { name: "phone-360", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 800 } } },
    { name: "phone-390", use: { ...devices["iPhone 14"], viewport: { width: 390, height: 844 }, defaultBrowserType: "chromium" } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
