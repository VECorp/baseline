import { expect, test } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, enterResult, matchButton, runId } from "./helpers"

test.use({ storageState: ADMIN_STATE })

const PLAYERS = ["Leila Rossi", "Diego Okafor", "Keisha Grant", "Devin Shaw"]

test("an admin runs a tournament: players, bracket, results, a correction and payouts", async ({ page }) => {
  const { manageUrl, slug } = await createTournament(page, {
    name: `E2E Singles ${runId()}`,
    format: "Singles",
  })

  await page.goto(`${manageUrl}/registrations`)
  for (const player of PLAYERS) await addPlayer(page, player)
  await expect(page.getByText("4 confirmed players")).toBeVisible()

  // Draft the bracket and swap two players with taps.
  await page.goto(`${manageUrl}/bracket`)
  await page.getByRole("button", { name: "Generate bracket" }).click()
  await expect(page.getByText("Bracket drafted with 4 entries.")).toBeVisible()
  await page
    .getByRole("button", { name: /^Select / })
    .first()
    .click()
  await page
    .getByRole("button", { name: /^Swap with / })
    .last()
    .click()
  await expect(page.getByText("Bracket updated").first()).toBeVisible()
  await page.getByRole("button", { name: "Publish bracket" }).click()
  await expect(page.getByText("Bracket published. Players have been emailed.")).toBeVisible()

  // Results move winners on; the 3rd-place match takes the semifinal losers.
  for (const match of ["SF 1", "SF 2", "Final", "3rd place"]) await enterResult(page, match)
  await expect(page.getByText("Final standings")).toBeVisible()

  // Changing a semifinal winner clears the matches it fed, once the admin confirms.
  await matchButton(page, "SF 1").click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("radio", { checked: false }).click()
  const sets = dialog.getByRole("spinbutton")
  const [a, b] = [await sets.nth(0).inputValue(), await sets.nth(1).inputValue()]
  await sets.nth(0).fill(b)
  await sets.nth(1).fill(a)
  await dialog.getByRole("button", { name: "Save correction" }).click()
  await expect(dialog.getByText(/also clears 2 later results/)).toBeVisible()
  await dialog.getByRole("button", { name: "Confirm correction" }).click()
  await expect(page.getByText("SF 1 result saved")).toBeVisible()
  for (const match of ["Final", "3rd place"]) await enterResult(page, match)

  // Prize money: Baseline's default rule pays the champion 75% of the $40 collected.
  await page.goto(`${manageUrl}/prizes`)
  const champion = page
    .getByRole("region", { name: /payouts$/ })
    .locator("li")
    .first()
  await expect(champion).toContainText("1st")
  await expect(champion).toContainText("$30")
  await champion.getByRole("button", { name: "Mark paid" }).click()
  await page
    .getByRole("dialog")
    .getByLabel(/How was it paid/)
    .fill("Sent by PayPal")
  await page.getByRole("dialog").getByRole("button", { name: "Mark paid" }).click()
  await expect(champion).toContainText("Sent by PayPal")

  // Everyone can see how it ended.
  await page.goto(`/tournaments/${slug}/bracket`)
  await expect(page.getByText("Final standings")).toBeVisible()
  await expect(page.getByLabel("Champion")).toBeVisible()
})
