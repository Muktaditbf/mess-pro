import { defineConfig } from "@playwright/test";

// Locally, PW_CHROMIUM_PATH points at the real Brave binary; CI uses bundled Chromium.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const port = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "tests/e2e",
  // Design-review screenshots are taken on demand, not in CI.
  testIgnore: process.env.CI
    ? ["**/screenshots.spec.ts", "**/readme-shots.spec.ts"]
    : ["**/readme-shots.spec.ts"].filter(() => !process.env.README_SHOTS),
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "on-first-retry",
    launchOptions: { executablePath },
  },
  projects: [
    {
      name: "phone",
      use: {
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: process.env.CI
      ? `npm run start -- -p ${port}`
      : `npm run dev -- -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
