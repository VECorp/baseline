import { expect, test } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, runId } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("an admin takes a tournament back to draft, moves the lobby and cancels it", async ({ page }) => {
  // A free event, so canceling it has nothing to refund.
  const { manageUrl, slug } = await createTournament(page, {
    name: `E2E ARAM Night ${runId()}`,
    format: "1v1",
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
  const lobby = "Lobby moved: join https://discord.gg/e2e-backup and check in at #lobby-2."
  await page.getByLabel("How to join").fill(lobby)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Tournament saved")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("How to join")).toHaveValue(lobby)

  await page.getByRole("button", { name: "Cancel tournament" }).click()
  const dialog = page.getByRole("alertdialog")
  await dialog.getByLabel("Message to players (optional)").fill("The servers are down tonight. Sorry, everyone!")
  // It's free, so there's nothing to refund.
  await dialog.getByRole("button", { name: "Cancel tournament" }).click()
  await expect(page.getByText("Tournament canceled", { exact: true })).toBeVisible()

  await page.goto(`/tournaments/${slug}`)
  await expect(page.getByText("Canceled").first()).toBeVisible()
})
