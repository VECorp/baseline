import { expect, test } from "@playwright/test"

import { ADMIN_STATE, createTournament, JOIN_DETAILS, latestEmail, runId, seriousViolations, signIn } from "./helpers"

const PLAYER = "ethan.mensah@demo.baseline.local"

test.describe("registration", () => {
  const name = `E2E Singles ${runId()}`
  let slug: string

  test.beforeAll(async ({ browser }) => {
    const admin = await browser.newPage({ storageState: ADMIN_STATE, viewport: { width: 1440, height: 900 } })
    ;({ slug } = await createTournament(admin, { name, format: "Singles" }))
    await admin.close()
  })

  test("a player registers, pays at checkout and gets a confirmation", async ({ page }) => {
    await signIn(page, PLAYER)
    await page.goto(`/tournaments/${slug}`)
    await page.getByRole("link", { name: /^Register/ }).click()
    // The form meets WCAG 2.1 AA.
    expect(await seriousViolations(page)).toEqual([])
    await page.getByRole("button", { name: "Continue to payment" }).click()
    await page.waitForURL("**/dev/checkout/**")
    await page.getByRole("button", { name: /^Pay / }).click()
    await expect(page.getByRole("heading", { name: "You're in!" })).toBeVisible({ timeout: 20_000 })

    // This run's tournament name is unique, so an email from an earlier run can't match.
    const mail = await latestEmail(PLAYER, new RegExp(`^You're in: ${name}$`))
    expect(mail.Text).toContain(slug)

    // The tournament page now knows them, and shows them how to join.
    await page.goto(`/tournaments/${slug}`)
    await expect(page.getByText("You're registered")).toBeVisible()
    await expect(page.getByText(JOIN_DETAILS)).toBeVisible()
  })
})
