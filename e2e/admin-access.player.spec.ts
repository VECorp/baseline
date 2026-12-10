import { expect, test } from "@playwright/test"

import { ADMIN_STATE, signIn } from "./helpers"

// A signed-in player must never see admin data: not by opening an admin page
// or a host workspace they're not on the team of, and not by replaying the
// request an admin's browser sends when switching tabs (a layout's check
// doesn't stop its pages from rendering).

const ME = "ethan.mensah@demo.baseline.local"
const EMAIL = /[a-z0-9.+-]+@(demo|test)\.baseline\.local/g
const othersEmails = (body: string) => [...new Set(body.match(EMAIL) ?? [])].filter((e) => e !== ME)

const ADMIN_PAGES = [
  "/admin",
  "/admin/users",
  "/admin/payments",
  "/admin/tournaments",
  "/admin/settings",
  "/admin/game",
  // Baseline's own workspace is for admins only.
  "/manage/baseline",
  "/manage/baseline/tournaments",
  "/manage/baseline/tournaments/new",
]

test("admin pages show players a 404 and none of anyone's data", async ({ page }) => {
  await signIn(page, ME)
  for (const path of ADMIN_PAGES) {
    const response = await page.request.get(path)
    expect(othersEmails(await response.text()), path).toEqual([])

    await page.goto(path)
    await expect(page.getByRole("heading", { name: "Lost in the fog" }), path).toBeVisible()
    await expect(page, path).toHaveTitle("Page not found")
  }
})

test("replaying an admin's tab-switch request leaks nothing to a player", async ({ page, browser }) => {
  // The admin switches from a tournament's overview to its registrations tab.
  const admin = await browser.newContext({ storageState: ADMIN_STATE })
  const adminPage = await admin.newPage()
  await adminPage.goto("/admin/tournaments")
  const href = await adminPage
    .getByRole("link", { name: /Thursday Night Ladder/ })
    .first()
    .getAttribute("href")
  await adminPage.goto(href!)
  const tabSwitch = adminPage.waitForRequest(
    (r) => r.url().includes("/registrations") && r.headers()["rsc"] === "1" && !r.headers()["next-router-prefetch"]
  )
  await adminPage.getByRole("link", { name: "Registrations" }).first().click()
  const request = await tabSwitch
  const headers = Object.fromEntries(
    Object.entries(request.headers()).filter(([name]) => name === "rsc" || name.startsWith("next-"))
  )
  const adminBody = await (await admin.request.get(request.url(), { headers })).text()
  expect(othersEmails(adminBody).length, "the admin sees registrants").toBeGreaterThan(0)
  await admin.close()

  // A player replays the same request with their own session.
  await signIn(page, ME)
  const replay = await page.request.get(request.url(), { headers })
  expect(othersEmails(await replay.text())).toEqual([])
})
