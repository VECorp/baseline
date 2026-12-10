import { execSync } from "node:child_process"

import { expect, test, type APIRequestContext } from "@playwright/test"

import { ADMIN_STATE, runId, seriousViolations, signIn } from "./helpers"

/** The one E2E super admin, made from the command line like the real one. */
const BOSS = {
  name: "E2E Super Admin",
  email: "e2e-superadmin@test.baseline.local",
  password: "e2e-superadmin-password-1",
}

/** Signs an account up the way anyone would (422: it's there from an earlier run). */
async function signUp(request: APIRequestContext, baseURL: string, account: typeof BOSS) {
  const response = await request.post("/api/auth/sign-up/email", { data: account, headers: { origin: baseURL } })
  expect(response.ok() || response.status() === 422, `sign-up: ${response.status()}`).toBe(true)
  return account
}

test("the super admin makes a player an admin and takes it away; a regular admin can't", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  const run = runId()
  const boss = await signUp(request, baseURL!, BOSS)
  const recruit = await signUp(request, baseURL!, {
    name: `E2E Recruit ${run}`,
    email: `e2e-recruit-${run}@test.baseline.local`,
    password: "e2e-password-1",
  })
  execSync(`pnpm make-admin --super ${boss.email}`, { stdio: "ignore" })

  await signIn(page, boss.email, boss.password)
  await page.goto(`/admin/users?q=${encodeURIComponent(recruit.email)}`)
  await page.getByRole("link", { name: new RegExp(recruit.name) }).click()
  await expect(page.getByRole("heading", { name: recruit.name, level: 1 })).toBeVisible()

  await page.getByRole("button", { name: "Make admin" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Make admin" }).click()
  await expect(page.getByText(`${recruit.name} is now an admin`)).toBeVisible()
  await expect(page.getByRole("heading", { level: 1 }).getByText("Admin", { exact: true })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  await page.getByRole("button", { name: "Remove admin" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove admin" }).click()
  await expect(page.getByText(`${recruit.name} is no longer an admin`)).toBeVisible()
  await expect(page.getByRole("alertdialog")).toBeHidden()
  await expect(page.getByRole("button", { name: "Make admin" })).toBeVisible()

  // Their own page: marked as the super admin, with no way to demote themselves.
  await page.goto(`/admin/users?q=${encodeURIComponent(boss.email)}`)
  await expect(page.getByRole("row", { name: new RegExp(boss.name) }).getByText("Super admin")).toBeVisible()
  await page.getByRole("link", { name: new RegExp(boss.name) }).click()
  await expect(page.getByRole("heading", { level: 1 }).getByText("Super admin")).toBeVisible()
  await expect(page.getByRole("button", { name: /admin$/ })).toHaveCount(0)

  // A regular admin sees the same player with no role controls, and the auth API's own admin endpoints are gone.
  const admin = await browser.newContext({ storageState: ADMIN_STATE })
  const adminPage = await admin.newPage()
  await adminPage.goto(`/admin/users?q=${encodeURIComponent(recruit.email)}`)
  await adminPage.getByRole("link", { name: new RegExp(recruit.name) }).click()
  await expect(adminPage.getByRole("heading", { name: recruit.name, level: 1 })).toBeVisible()
  await expect(adminPage.getByRole("button", { name: "Make admin" })).toHaveCount(0)
  const setRole = await adminPage.request.post("/api/auth/admin/set-role", {
    data: { userId: "local_admin", role: "user" },
    headers: { origin: baseURL! },
  })
  expect(setRole.status()).toBe(404)
  await admin.close()
})

test("the super admin bans an account, the player appeals, and the super admin lifts it; a regular admin can't", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  // Long: two accounts, a ban, a sign-in, an appeal and its decision.
  test.setTimeout(150_000)
  const run = runId()
  const boss = await signUp(request, baseURL!, BOSS)
  const smurf = await signUp(request, baseURL!, {
    name: `E2E Smurf ${run}`,
    email: `e2e-smurf-${run}@test.baseline.local`,
    password: "e2e-password-1",
  })
  execSync(`pnpm make-admin --super ${boss.email}`, { stdio: "ignore" })

  await signIn(page, boss.email, boss.password)
  await page.goto(`/admin/users?q=${encodeURIComponent(smurf.email)}`)
  await page.getByRole("link", { name: new RegExp(smurf.name) }).click()
  await page.getByRole("button", { name: "Ban", exact: true }).click()
  const dialog = page.getByRole("alertdialog")
  await expect(dialog.getByRole("button", { name: "Ban", exact: true })).toBeDisabled()
  await dialog.getByLabel("For").selectOption("Until I lift it")
  await dialog.getByLabel("Why").fill("Played on someone else's account")
  expect(await seriousViolations(page)).toEqual([])
  await dialog.getByRole("button", { name: "Ban", exact: true }).click()
  await expect(page.getByText(`${smurf.name} is banned`)).toBeVisible()
  await expect(page.getByRole("alert").filter({ hasText: "Banned until lifted" })).toContainText(
    "Played on someone else's account"
  )

  // They can't sign in, and are told why.
  const outside = await browser.newContext()
  const them = await outside.newPage()
  await them.goto("/sign-in")
  await them.getByLabel("Email").fill(smurf.email)
  await them.getByLabel("Password", { exact: true }).fill(smurf.password)
  await them.getByRole("button", { name: "Sign in" }).click()
  await expect(them.getByText("This account is banned: Played on someone else's account")).toBeVisible()

  // They appeal from the sign-in page.
  await them.getByRole("link", { name: "Appeal this ban" }).click()
  await them.waitForURL("**/appeal?email=*")
  // Next keeps the sign-in page in the document (hidden), so aim at the appeal form.
  const appeal = them.locator("form").filter({ has: them.getByRole("button", { name: "Send appeal" }) })
  await expect(appeal.getByLabel("Email")).toHaveValue(smurf.email)
  await appeal.getByLabel("Password", { exact: true }).fill(smurf.password)
  await appeal
    .getByLabel("Why should we lift your ban?")
    .fill("My little brother used my account. It won't happen again.")
  expect(await seriousViolations(them)).toEqual([])
  await appeal.getByRole("button", { name: "Send appeal" }).click()
  await expect(them.getByText(/Your appeal is in/)).toBeVisible()

  // A regular admin sees the ban and the appeal, but can't decide it.
  const admin = await browser.newContext({ storageState: ADMIN_STATE })
  const adminPage = await admin.newPage()
  await adminPage.goto("/admin/users?filter=appeals")
  await adminPage.getByRole("link", { name: new RegExp(smurf.name) }).click()
  await expect(adminPage.getByText("Banned until lifted").first()).toBeVisible()
  await expect(adminPage.getByText("My little brother used my account. It won't happen again.")).toBeVisible()
  await expect(adminPage.getByText("Waiting for the super admin.")).toBeVisible()
  await expect(adminPage.getByRole("button", { name: /^(Ban|Unban|Accept and lift the ban|Turn down)$/ })).toHaveCount(
    0
  )
  await admin.close()

  // The super admin accepts it: the ban is lifted, and the history says so.
  await page.reload()
  const history = page.getByText("Ban history").locator("xpath=ancestor::*[@data-slot='card'][1]")
  await history.getByLabel("Reply (optional)").fill("Thanks for explaining. Keep your account to yourself.")
  expect(await seriousViolations(page)).toEqual([])
  await history.getByRole("button", { name: "Accept and lift the ban" }).click()
  await expect(page.getByText(`${smurf.name}'s ban is lifted`)).toBeVisible()
  await expect(history.getByText("Appeal accepted")).toBeVisible()
  await expect(history.getByText(/Lifted .* by E2E Super Admin/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Ban", exact: true })).toBeVisible()

  // They're back.
  await them.goto("/sign-in")
  await them.getByLabel("Email").fill(smurf.email)
  await them.getByLabel("Password", { exact: true }).fill(smurf.password)
  await them.getByRole("button", { name: "Sign in" }).click()
  await them.waitForURL((url) => !url.pathname.startsWith("/sign-in"))
  await outside.close()
})
