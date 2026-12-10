import { expect, test } from "@playwright/test"

import { ADMIN_STATE, createTournament, runId, signIn } from "./helpers"

// The winner's prize grows as players pay, without anyone reloading the page.

test("the prize on a tournament page grows live when a player pays", async ({ page, browser }) => {
  // Baseline's default prize rule: the winner takes 75% of entry fees, rounded up to the dollar.
  const admin = await browser.newPage({ storageState: ADMIN_STATE, viewport: { width: 1440, height: 900 } })
  const { slug } = await createTournament(admin, {
    name: `E2E Live Prize ${runId()}`,
    format: "Singles",
  })
  await admin.close()

  // A visitor keeps the tournament page open.
  const visitor = await browser.newPage()
  await visitor.goto(`/tournaments/${slug}`)
  const prize = visitor.getByRole("region", { name: "Winner takes" })
  await expect(prize).toContainText("$0")
  await expect(prize).toContainText("Be the first in")

  // A player registers and pays $10.
  await signIn(page, "ethan.mensah@demo.baseline.local")
  await page.goto(`/tournaments/${slug}`)
  await page.getByRole("link", { name: /^Register/ }).click()
  await page.getByRole("button", { name: "Continue to payment" }).click()
  await page.waitForURL("**/dev/checkout/**")
  await page.getByRole("button", { name: /^Pay / }).click()
  await expect(page.getByRole("heading", { name: "You're in!" })).toBeVisible({ timeout: 20_000 })

  // 75% of $10 is $7.50, paid as $8: the visitor's page catches up on its next check.
  await expect(prize).toContainText("$8", { timeout: 25_000 })
  await expect(prize).toContainText("Grows with every entry")
  await visitor.close()
})
