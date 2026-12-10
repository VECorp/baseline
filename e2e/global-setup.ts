import { execSync } from "node:child_process"
import { mkdirSync } from "node:fs"

import { chromium, type FullConfig } from "@playwright/test"

import { startFakeRiot } from "./fake-riot-server"
import { ADMIN, ADMIN_STATE } from "./helpers"

/**
 * Makes sure the demo community exists (idempotent) and that an admin account
 * is signed in once, so admin specs reuse its session.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL!
  // The dev server asks this instead of Riot (RIOT_API_URL in playwright.config.ts).
  const stopFakeRiot = await startFakeRiot()
  execSync("pnpm db:seed --demo", { stdio: "inherit" })

  const signUp = await fetch(`${baseURL}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: baseURL },
    body: JSON.stringify(ADMIN),
  })
  // 422: the account already exists from an earlier run.
  if (!signUp.ok && signUp.status !== 422) throw new Error(`Couldn't create the E2E admin (${signUp.status})`)
  execSync(`pnpm make-admin ${ADMIN.email}`, { stdio: "inherit" })

  mkdirSync("e2e/.auth", { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ baseURL })
  await page.goto("/sign-in")
  await page.getByLabel("Email").fill(ADMIN.email)
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password)
  await page.getByRole("button", { name: "Sign in" }).click()
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"))
  await page.context().storageState({ path: ADMIN_STATE })
  await browser.close()
  return stopFakeRiot
}
