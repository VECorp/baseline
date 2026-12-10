import { expect, test } from "@playwright/test"

import { ADMIN_STATE, createTournament, runId, signIn } from "./helpers"

// A captain registers a duo and pays for both spots; a teammate joins through
// the invite link, and the admin sees them both in.

const CAPTAIN = "ethan.mensah@demo.baseline.local"
const TEAMMATE = "diego.okafor@demo.baseline.local"

test("a teammate joins through the invite link on a spot the captain paid for", async ({ page, browser }) => {
  const admin = await browser.newPage({ storageState: ADMIN_STATE, viewport: { width: 1440, height: 900 } })
  const { manageUrl, slug } = await createTournament(admin, {
    name: `E2E Duos ${runId()}`,
    format: "2v2 (teams of 2)",
  })

  // The captain creates the team and covers both spots.
  await signIn(page, CAPTAIN)
  await page.goto(`/tournaments/${slug}`)
  await page.getByRole("link", { name: /^Register/ }).click()
  await page.getByRole("radio", { name: /Create a team/ }).check()
  await page.getByLabel("Team name").fill(`Aces ${runId()}`)
  await page.getByRole("radio", { name: /The whole team/ }).check()
  await page.getByRole("button", { name: "Continue to payment" }).click()
  await page.waitForURL("**/dev/checkout/**")
  await page.getByRole("button", { name: /^Pay / }).click()
  await expect(page.getByRole("heading", { name: "You're in!" })).toBeVisible({ timeout: 20_000 })
  const inviteUrl = await page.getByRole("textbox", { name: "Team invite link" }).inputValue()

  // The teammate opens the link; their spot is already paid.
  const teammate = await browser.newPage()
  await signIn(teammate, TEAMMATE)
  await teammate.goto(new URL(inviteUrl).pathname)
  await teammate.getByRole("button", { name: /^Join Team .* \(your spot is paid\)$/ }).click()
  await expect(teammate.getByRole("heading", { name: "You're in!" })).toBeVisible({ timeout: 20_000 })
  await teammate.close()

  // The admin sees both of them in, on one team.
  await admin.goto(`${manageUrl}/registrations`)
  await expect(admin.getByText("2 confirmed players · 1 team")).toBeVisible()
  await admin.close()
})
