import { defineConfig, devices } from "@playwright/test";
import { testEnv } from "./test/env";

const baseURL = "http://localhost:3100";
export const e2eEnv = { ...testEnv, BETTER_AUTH_URL: baseURL, NEXT_PUBLIC_API_URL: baseURL };

/** Every screen in a desktop browser and on a phone, against `next dev` with the test database. */
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL, trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["iPhone 13"], browserName: "chromium" } },
  ],
  webServer: {
    command: "npx next dev -p 3100",
    url: `${baseURL}/sign-in`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    // `next dev` picks its own NODE_ENV. An empty key keeps timetable search on the bundled sample.
    env: { ...Object.fromEntries(Object.entries(e2eEnv).filter(([key]) => key !== "NODE_ENV")), RAILRADAR_API_KEY: "" },
  },
});
