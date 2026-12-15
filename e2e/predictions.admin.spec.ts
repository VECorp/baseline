import { devices, expect, test, type Page } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, enterResult, runId, signIn } from "./helpers"

test.use({ storageState: ADMIN_STATE })

const PLAYERS = ["Leila Rossi", "Diego Okafor", "Keisha Grant", "Devin Shaw"]
const FANS = [
  { name: "Ethan Mensah", email: "ethan.mensah@demo.baseline.local" },
  { name: "Jordan Rivera", email: "jordan.rivera@demo.baseline.local" },
]
const OUTSIDER = "andre.silva@demo.baseline.local"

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

/** Makes someone a member with points to spend (the demo data outlives a run, so they may be one already). */
async function makeMember(page: Page, fan: (typeof FANS)[number]) {
  await page.goto("/admin/predictions")
  // The list streams in; wait for it before checking who's on it.
  await page.getByRole("button", { name: "Add a member" }).waitFor()
  const row = page.getByRole("row").filter({ hasText: fan.email })
  if (await row.count()) {
    await row.getByRole("button", { name: "Points" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByLabel("Points", { exact: true }).fill("1000")
    await dialog.getByRole("button", { name: "Give points" }).click()
    await expect(page.getByText(`Gave ${fan.name} 1,000 points.`)).toBeVisible()
    return
  }
  await page.getByRole("button", { name: "Add a member" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Find someone").fill(fan.name.split(" ")[0])
  await dialog.getByRole("button", { name: new RegExp(fan.name) }).click()
  await expect(dialog.getByLabel("Points to start with")).toHaveValue("1000")
  await dialog.getByRole("button", { name: "Add member" }).click()
  await expect(page.getByText(`${fan.name} can make predictions.`)).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: fan.email })).toBeVisible()
}

test("members pick winners with points the admins give them, and trade what they win for rewards", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000)
  const name = `E2E Predict ${runId()}`
  const reward = `E2E Shirt ${runId()}`
  const { manageUrl } = await createTournament(page, { name, format: "Singles", fee: "0" })
  await page.goto(`${manageUrl}/registrations`)
  for (const player of PLAYERS) await addPlayer(page, player)
  await page.goto(`${manageUrl}/bracket`)
  await page.getByRole("button", { name: "Generate bracket" }).click()
  await expect(page.getByText("Bracket drafted with 4 entries.")).toBeVisible()
  await page.getByRole("button", { name: "Publish bracket" }).click()
  await expect(page.getByText("Bracket published. Players have been emailed.")).toBeVisible()

  // The admin adds two members and a reward.
  for (const fan of FANS) await makeMember(page, fan)
  await page.goto("/admin/predictions?tab=rewards")
  await page.getByRole("button", { name: "Add a reward" }).click()
  const rewardDialog = page.getByRole("dialog")
  await rewardDialog.getByLabel("Name").fill(reward)
  await rewardDialog.getByLabel("Points", { exact: true }).fill("150")
  await rewardDialog.getByLabel(/How many/).fill("1")
  await rewardDialog.getByRole("button", { name: "Add reward" }).click()
  await expect(page.getByRole("row").filter({ hasText: reward })).toBeVisible()

  // Someone who isn't a member can look but not pick.
  const outsiderContext = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const outsider = await outsiderContext.newPage()
  await signIn(outsider, OUTSIDER)
  await outsider.goto("/predict")
  await expect(outsider.getByText("Predictions are for members", { exact: true })).toBeVisible()
  await expect(card(outsider, name).getByRole("button").first()).toBeDisabled()
  await outsiderContext.close()

  // A member, on their phone, picks the first player of SF 1.
  const phone = await browser.newContext({ ...devices["Pixel 7"] })
  const fan = await phone.newPage()
  await signIn(fan, FANS[0].email)
  await pick(fan, name, 0, 100)
  await expect(card(fan, name).getByText("100 points from 1 person")).toBeVisible()

  // Another member backs the other player; the crowd is split 50/50.
  const laptop = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const other = await laptop.newPage()
  await signIn(other, FANS[1].email)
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
  await fan.goto("/predict")
  await expect(card(fan, name)).toHaveCount(0)
  await other.goto("/predict?tab=mine")
  await expect(other.getByRole("listitem").filter({ hasText: name }).getByText("Lost")).toBeVisible()

  // The fan trades points for the shirt, and an admin hands it over.
  await fan.goto("/predict?tab=rewards")
  const shirt = fan.getByRole("article").filter({ hasText: reward })
  await expect(shirt.getByText("1 left")).toBeVisible()
  await shirt.getByRole("button", { name: "Get it" }).click()
  await shirt.getByLabel(/Anything the organizers should know/).fill("Size M")
  await shirt.getByRole("button", { name: "Trade 150 points" }).click()
  const mine = fan.getByRole("listitem").filter({ hasText: reward })
  await expect(mine.getByText("Waiting for pickup")).toBeVisible()
  await expect(shirt.getByRole("button", { name: "Out of stock" })).toBeDisabled()

  await page.goto("/admin/predictions?tab=rewards")
  const request = page.getByRole("row").filter({ hasText: reward }).filter({ hasText: "Size M" })
  await request.getByRole("button", { name: "Handed over" }).click()
  await expect(request.getByText("Handed over")).toBeVisible()
  await fan.reload()
  await expect(mine.getByText("Handed over")).toBeVisible()

  await phone.close()
  await laptop.close()
})
