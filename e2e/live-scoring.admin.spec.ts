import { devices, expect, test } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, matchButton, runId, signIn } from "./helpers"

test.use({ storageState: ADMIN_STATE })

const PLAYERS = ["Leila Rossi", "Diego Okafor", "Keisha Grant", "Devin Shaw"]
const UMPIRE = { name: "Ethan Mensah", email: "ethan.mensah@demo.baseline.local" }

test("an umpire scores a match point by point on a phone and everyone watching sees it live", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000)
  const { manageUrl, slug } = await createTournament(page, { name: `E2E Live ${runId()}`, format: "Singles", fee: "0" })
  await page.goto(`${manageUrl}/registrations`)
  for (const player of PLAYERS) await addPlayer(page, player)
  await page.goto(`${manageUrl}/bracket`)
  await page.getByRole("button", { name: "Generate bracket" }).click()
  await expect(page.getByText("Bracket drafted with 4 entries.")).toBeVisible()
  await page.getByRole("button", { name: "Publish bracket" }).click()
  await expect(page.getByText("Bracket published. Players have been emailed.")).toBeVisible()

  // The organizer makes someone the umpire of SF 1.
  await matchButton(page, "SF 1").click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("tab", { name: "Umpire" }).click()
  await dialog.getByLabel("Assign an umpire").fill("Ethan")
  await dialog.getByRole("button", { name: new RegExp(UMPIRE.name) }).click()
  await expect(page.getByText(`${UMPIRE.name} is umpiring SF 1`)).toBeVisible()
  await expect(dialog.getByText(UMPIRE.name, { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")

  // The umpire, on their phone.
  const phone = await browser.newContext({ ...devices["Pixel 7"] })
  const umpire = await phone.newPage()
  await signIn(umpire, UMPIRE.email)
  await umpire.goto("/score")
  await umpire.getByRole("link", { name: /SF 1/ }).click()
  await expect(umpire.getByText("Who serves first?")).toBeVisible()
  await umpire.getByRole("radio").first().check({ force: true })
  await umpire.getByRole("button", { name: "Start scoring" }).click()

  const pointFor = (side: 0 | 1) => umpire.getByRole("button", { name: /^Point/ }).nth(side)
  // The first server has the ball.
  await expect(pointFor(0).getByRole("img", { name: "Serving" })).toBeVisible()
  await pointFor(0).click()
  await pointFor(0).click()
  await pointFor(1).click()
  const score = umpire.getByRole("table", { name: "Score" })
  await expect(score.getByRole("row").nth(0)).toContainText("30")
  await expect(score.getByRole("row").nth(1)).toContainText("15")
  // A wrong tap is taken back.
  await pointFor(1).click()
  await umpire.getByRole("button", { name: "Undo" }).click()
  await expect(score.getByRole("row").nth(1)).toContainText("15")
  await expect(umpire.getByText("Saved")).toBeVisible()

  // Someone following the tournament sees the live score and who's serving.
  const viewerContext = await browser.newContext()
  const viewer = await viewerContext.newPage()
  await viewer.goto(`/tournaments/${slug}/bracket`)
  const liveNow = viewer.getByRole("region", { name: "Live now" })
  await expect(liveNow.getByRole("table", { name: "Score" })).toBeVisible()
  await expect(liveNow.getByRole("img", { name: "Serving" })).toHaveCount(1)
  await expect(liveNow.getByRole("row").nth(0)).toContainText("30")

  // The game goes on: the viewer's scoreboard follows without a reload.
  await pointFor(0).click()
  await pointFor(0).click()
  await expect(liveNow.getByRole("row").nth(0)).toContainText("1", { timeout: 15_000 })

  // The rest of the match: side 0 wins 6-1 6-0 (the first game is already theirs).
  for (let point = 0; point < 4 * 5 + 4 * 6; point++) await pointFor(0).click()
  await expect(umpire.getByText(/won 6-0 6-0|won 6-\d 6-0/)).toBeVisible()
  await expect(umpire.getByText("The result is in the bracket and the winner moves on.")).toBeVisible()

  // The bracket has the result, set by set.
  await page.goto(`${manageUrl}/bracket`)
  await expect(matchButton(page, "SF 1")).toContainText("6")
  await viewer.goto(`/tournaments/${slug}/bracket`)
  await expect(viewer.getByRole("region", { name: "Live now" }).getByText("Final")).toBeVisible()

  await phone.close()
  await viewerContext.close()
})
