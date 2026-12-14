import { devices, expect, test, type Page } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, enterResult, runId, signIn } from "./helpers"

test.use({ storageState: ADMIN_STATE })

const PLAYERS = ["Leila Rossi", "Diego Okafor", "Keisha Grant", "Devin Shaw"]
const FANS = ["ethan.mensah@demo.baseline.local", "jordan.rivera@demo.baseline.local"]

/** The SF 1 card of this run's tournament on the Predict page. */
const card = (page: Page, tournament: string) =>
  page.getByRole("article").filter({ hasText: tournament }).filter({ hasText: "SF 1" })

async function pick(page: Page, tournament: string, side: 0 | 1, points: number) {
  await page.goto("/predict")
  const market = card(page, tournament)
  await market.getByRole("group", { name: "Pick the winner" }).getByRole("button").nth(side).click()
  await market.getByRole("button", { name: String(points), exact: true }).click()
  await market.getByRole("button", { name: new RegExp(`^Put ${points} points on`) }).click()
  await expect(market.getByText(new RegExp(`Your pick: ${points} on`))).toBeVisible({ timeout: 20_000 })
}

test("fans pick a winner with free points and the pool goes to the people who picked right", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000)
  const name = `E2E Predict ${runId()}`
  const { manageUrl } = await createTournament(page, { name, format: "Singles", fee: "0" })
  await page.goto(`${manageUrl}/registrations`)
  for (const player of PLAYERS) await addPlayer(page, player)
  await page.goto(`${manageUrl}/bracket`)
  await page.getByRole("button", { name: "Generate bracket" }).click()
  await expect(page.getByText("Bracket drafted with 4 entries.")).toBeVisible()
  await page.getByRole("button", { name: "Publish bracket" }).click()
  await expect(page.getByText("Bracket published. Players have been emailed.")).toBeVisible()

  // A fan, on their phone, picks the first player of SF 1.
  const phone = await browser.newContext({ ...devices["Pixel 7"] })
  const fan = await phone.newPage()
  await signIn(fan, FANS[0])
  await pick(fan, name, 0, 100)
  await expect(card(fan, name).getByText("100 points from 1 person")).toBeVisible()

  // Another fan backs the other player; the crowd is split 50/50.
  const laptop = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const other = await laptop.newPage()
  await signIn(other, FANS[1])
  await pick(other, name, 1, 100)
  await expect(card(other, name).getByText("200 points from 2 people")).toBeVisible()
  await expect(card(other, name).getByText("50%")).toHaveCount(2)

  // The first player wins: the fan gets the whole pool.
  await page.goto(`${manageUrl}/bracket`)
  await enterResult(page, "SF 1", 0)
  await fan.goto("/predict?tab=mine")
  const row = fan.getByRole("listitem").filter({ hasText: name })
  await expect(row.getByText("Won")).toBeVisible()
  await expect(row.getByText("+100")).toBeVisible()
  // The match is no longer open for picks.
  await fan.goto("/predict")
  await expect(card(fan, name)).toHaveCount(0)

  await other.goto("/predict?tab=mine")
  await expect(other.getByRole("listitem").filter({ hasText: name }).getByText("Lost")).toBeVisible()

  await phone.close()
  await laptop.close()
})
