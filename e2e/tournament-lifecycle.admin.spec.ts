import { expect, test } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, runId } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("an admin takes a tournament back to draft, moves the courts and cancels it", async ({ page }) => {
  // A free event, so canceling it has nothing to refund.
  const { manageUrl, slug } = await createTournament(page, {
    name: `E2E Court Night ${runId()}`,
    format: "Singles",
    fee: "0",
  })

  // Nobody has registered yet, so it can go back to draft, out of public view.
  await page.getByRole("button", { name: "Unpublish" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Unpublish" }).click()
  await expect(page.getByText("Tournament moved back to draft")).toBeVisible()
  await expect(page.getByRole("link", { name: "Public page" })).toBeHidden()
  await page.getByRole("button", { name: "Publish" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Tournament published")).toBeVisible()

  await page.goto(`${manageUrl}/registrations`)
  await addPlayer(page, "Ava Novak")

  // Join details can change after players are in.
  // Editing a field that already has text before React hydrates gets reset under the cursor, so let the page settle.
  await page.goto(`${manageUrl}/settings`, { waitUntil: "networkidle" })
  const courts = "Courts moved: play at E2E Backup Club, courts 3 and 4, and check in at the front desk."
  await page.getByLabel("Where to play").fill(courts)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Tournament saved")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("Where to play")).toHaveValue(courts)

  await page.getByRole("button", { name: "Cancel tournament" }).click()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByLabel("Message to players (optional)").fill("The courts are flooded tonight. Sorry, everyone!")
  // It's free, so there's nothing to refund.
  await dialog.getByRole("button", { name: "Cancel tournament" }).click()
  await expect(page.getByText("Tournament canceled", { exact: true })).toBeVisible()

  await page.goto(`/tournaments/${slug}`)
  await expect(page.getByText("Canceled").first()).toBeVisible()
})
