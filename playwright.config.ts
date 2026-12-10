import { defineConfig, devices } from "@playwright/test"

import { FAKE_RIOT_PORT } from "./e2e/fake-riot-server"

const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3600}`

/**
 * End-to-end tests drive the real app (dev server, local Postgres and Mailpit
 * from docker compose) like a person would. Specs share one database, so they
 * run one at a time. Player flows run on a phone, admin flows on a laptop.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "phone", testMatch: /\.(player|community)\.spec\.ts$/, use: { ...devices["Pixel 7"] } },
    {
      name: "laptop",
      testMatch: /\.(admin|community)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: "pnpm dev",
    // Dummy Google credentials, so "Continue with Google" shows (the specs only follow it as far as Google's sign-in page).
    env: {
      NO_OPEN: "1",
      // A full run compiles every page: the dev server peaks around 8.5 GB, over pnpm dev's 6G default.
      DEV_MEMORY_MAX: "10G",
      GOOGLE_CLIENT_ID: "e2e-google-client-id",
      GOOGLE_CLIENT_SECRET: "e2e-google-secret",
      // Riot is the fake in e2e/fake-riot-server.ts (started by global-setup.ts), never the real one.
      RIOT_API_KEY: "e2e-riot-key",
      RIOT_API_URL: `http://localhost:${FAKE_RIOT_PORT}`,
    },
    url: baseURL,
    reuseExistingServer: true,
    timeout: 180_000,
  },
})
