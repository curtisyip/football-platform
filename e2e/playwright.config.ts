import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests of the critical organiser flows (CLAUDE.md, Testing). They run against
 * the built apps: the API from apps/api/dist on port 3100 and the web app through
 * `vite preview` on port 4173, which forwards /api to that API. Run `pnpm build` first.
 * Needs Postgres with migrations applied (DATABASE_URL, or apps/api/.env locally).
 */
const API_PORT = 3100;
const WEB_ORIGIN = "http://localhost:4173";

export default defineConfig({
  testDir: "tests",
  globalSetup: "./global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: WEB_ORIGIN,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // N9: usable at 360 px width.
    {
      name: "phone-360",
      use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 740 }, hasTouch: true },
    },
  ],
  webServer: [
    {
      command: "node dist/main.js",
      cwd: "../apps/api",
      url: `http://localhost:${API_PORT}/api/health`,
      env: { PORT: String(API_PORT), APP_ORIGIN: WEB_ORIGIN },
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: "pnpm exec vite preview --port 4173 --strictPort",
      cwd: "../apps/web",
      url: WEB_ORIGIN,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
