import { expect, test } from "@playwright/test"

import { ADMIN_STATE, createTournament, latestEmail, runId } from "./helpers"

// A new player's card waits for an admin's approval; until then they can't sign up for tournaments.

test("a new player waits for approval, then registers and pays once an admin approves them", async ({
  page,
  browser,
}) => {
  const run = runId()
  const name = `Jamie Rivera ${run}`
  const email = `jamie.${run}@test.baseline.local`

  const admin = await browser.newPage({ storageState: ADMIN_STATE, viewport: { width: 1440, height: 900 } })
  const { slug } = await createTournament(admin, { name: `E2E Approval Cup ${run}`, format: "Singles" })

  // They sign up and build their card.
  await page.goto("/sign-up")
  await page.getByLabel("Name").fill(name)
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill("jamie-password-1")
  await page.getByRole("button", { name: "Create account" }).click()
  await page.waitForURL("**/onboarding**")
  await page.getByLabel("Full name").fill(name)
  await page.getByLabel("Birth date").fill("1994-02-20")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=2")
  await page.getByRole("button", { name: "Skip for now" }).click()
  await page.waitForURL("**/onboarding?step=3")
  await page.getByRole("group", { name: "NTRP rating" }).getByRole("button", { name: "4.0" }).click()
  await page.getByRole("group", { name: "Plays" }).getByRole("button", { name: "Right-handed" }).click()
  await page.getByRole("group", { name: "Backhand" }).getByRole("button", { name: "Two-handed" }).click()
  await page.getByLabel("Started playing in").selectOption("2015")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=4")
  await page.getByRole("button", { name: "Finish" }).click()
  await page.waitForURL("**/me?welcome=1")

  // Their card says it's waiting, and the tournament won't take them yet.
  await expect(page.getByRole("article", { name: `${name}'s player card` })).toContainText("Waiting for approval")
  await expect(page.getByRole("alert").filter({ hasText: "Waiting for approval" })).toBeVisible()
  await page.goto(`/tournaments/${slug}/register`)
  await expect(page.getByText("Waiting for approval")).toBeVisible()
  await expect(page.getByRole("button", { name: "Continue to payment" })).toHaveCount(0)

  // An admin finds them in the waiting list and approves them.
  await admin.goto(`/admin/users?filter=pending&q=${encodeURIComponent(email)}`)
  await admin
    .getByRole("link", { name: new RegExp(name) })
    .first()
    .click()
  await admin.waitForURL(/\/admin\/users\/[^/?]+$/)
  await admin.getByRole("button", { name: "Approve player" }).click()
  await expect(admin.getByText(`${name} is approved`)).toBeVisible()
  await admin.close()

  // They confirm their email (registering needs it), and can now register and pay.
  const mail = await latestEmail(email, /Confirm your email/)
  const link = mail.Text.match(/https?:\/\/\S+verify-email\S+/)?.[0]
  await page.goto(link!)
  await page.goto(`/tournaments/${slug}/register`)
  await page.getByRole("button", { name: "Continue to payment" }).click()
  await page.waitForURL("**/dev/checkout/**")
  await page.getByRole("button", { name: /^Pay / }).click()
  await expect(page.getByRole("heading", { name: "You're in!" })).toBeVisible({ timeout: 20_000 })
  await page.goto("/me")
  await expect(page.getByText("Waiting for approval")).toHaveCount(0)
})
