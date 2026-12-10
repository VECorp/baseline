import { expect, test } from "@playwright/test"

import { ADMIN_STATE, OFFICIAL_WORKSPACE, seriousViolations } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("the admin portal has no serious accessibility problems", async ({ page }) => {
  for (const path of [
    "/admin",
    "/admin/tournaments",
    "/admin/tournaments?filter=featured",
    "/admin/hosts",
    "/admin/hosts/late-night-tennis",
    "/admin/hosts/baseline",
    "/admin/reports",
    "/admin/reports?filter=resolved",
    "/admin/game",
    "/admin/users",
    "/admin/payments",
    "/admin/settings",
  ]) {
    await page.goto(path)
    expect(await seriousViolations(page), path).toEqual([])
  }
  // A live tournament's tabs, in Baseline's workspace, reached the way an admin would.
  await page.goto("/admin/tournaments")
  await page.getByRole("link", { name: /Thursday Night Ladder/ }).click()
  await page.waitForURL(/\/manage\/baseline\/tournaments\/[0-9a-f-]{36}$/)
  const base = new URL(page.url()).pathname
  for (const tab of ["", "/registrations", "/bracket", "/prizes", "/settings"]) {
    await page.goto(base + tab)
    expect(await seriousViolations(page), base + tab).toEqual([])
  }
})

test("the host workspace has no serious accessibility problems", async ({ page }) => {
  for (const path of [
    "/manage",
    "/manage/new",
    OFFICIAL_WORKSPACE,
    `${OFFICIAL_WORKSPACE}/tournaments`,
    `${OFFICIAL_WORKSPACE}/tournaments/new`,
    `${OFFICIAL_WORKSPACE}/settings`,
  ]) {
    await page.goto(path)
    expect(await seriousViolations(page), path).toEqual([])
  }
})
