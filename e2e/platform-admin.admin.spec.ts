import { expect, test } from "@playwright/test"

import { LEAGUE_OF_LEGENDS } from "../src/lib/game/league-of-legends"
import { ADMIN_STATE, createTournament, runId, seriousViolations } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("an admin tunes the game: a mode's description saves, and a rank players hold can't be removed", async ({
  page,
}) => {
  await page.goto("/admin/game")
  await expect(page.getByRole("heading", { name: "League of Legends", level: 1 })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  // The dev database is shared, so the description goes back to the game's default afterwards
  // (not to whatever is there now, so a run that failed halfway can't leave its edit behind for good).
  const description = page.getByLabel("Description (optional)").first()
  const before = LEAGUE_OF_LEGENDS.modes[0].description!
  const edited = `E2E ${runId()}`
  await description.fill(edited)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Game settings saved")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("Description (optional)").first()).toHaveValue(edited)
  await page.getByLabel("Description (optional)").first().fill(before)
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText("Game settings saved").first()).toBeVisible()

  // Demo players are Gold, so Gold can be renamed but not removed.
  await page.reload()
  await expect(page.getByLabel("Rank 4", { exact: true })).toHaveValue("Gold")
  await page.getByRole("button", { name: "Remove rank" }).nth(3).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByText(/have the rank "Gold"\. Rename it instead/)).toBeVisible()
})

test("an admin features a tournament, hands it to a community host and back, and suspends and reinstates the host", async ({
  page,
}) => {
  test.setTimeout(150_000)
  const run = runId()
  const hostName = `E2E Movers ${run}`
  const handle = `e2e-movers-${run}`
  await page.goto("/manage/new")
  await page.getByLabel("Host name").fill(hostName)
  await expect(page.getByLabel("Handle")).toHaveValue(handle)
  await page.getByRole("button", { name: "Create host page" }).click()
  await page.waitForURL(`**/manage/${handle}`)
  const name = `E2E Move Cup ${run}`
  const { manageUrl, slug } = await createTournament(page, { name, format: "1v1", fee: "0" })

  // On the home page from the tournaments list, then off again.
  await page.goto(`/admin/tournaments?q=${encodeURIComponent(name)}`)
  const star = page.getByRole("button", { name: `Feature ${name} on the home page` })
  await expect(star).toHaveAttribute("aria-pressed", "false")
  await star.click()
  await expect(page.getByText(`${name} is featured on the home page`)).toBeVisible()
  await page.getByRole("tab", { name: "Featured" }).click()
  await page.waitForURL(/filter=featured/)
  await expect(star).toHaveAttribute("aria-pressed", "true")
  expect(await seriousViolations(page)).toEqual([])
  await star.click()
  await expect(page.getByText(`${name} is off the home page`)).toBeVisible()
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0)

  // Handed to the community host from its settings...
  await page.goto(`${manageUrl}/settings`)
  await page.getByRole("button", { name: `Move ${name}` }).click()
  const move = page.getByRole("dialog")
  await move.getByLabel("New host").fill(hostName)
  await move.getByRole("button", { name: new RegExp(hostName) }).click()
  await move.getByRole("button", { name: "Move tournament" }).click()
  await page.waitForURL(`**/manage/${handle}/tournaments/*/settings`)
  await expect(page.getByText(`${name} moved to ${hostName}`)).toBeVisible()
  await page.goto(`/tournaments/${slug}`)
  await expect(page.getByText(`Hosted by ${hostName}`)).toBeVisible()

  // ...and back to Baseline from the host's admin page.
  await page.goto(`/admin/hosts/${handle}`)
  const tournaments = page.getByRole("list", { name: "Tournaments" })
  await tournaments.getByRole("button", { name: `Move ${name}` }).click()
  await move.getByLabel("New host").fill("Baseline")
  await move.getByRole("button", { name: /^Baseline/ }).click()
  await move.getByRole("button", { name: "Move tournament" }).click()
  await expect(page.getByText(`${name} moved to Baseline`)).toBeVisible()
  await expect(page.getByText("No tournaments yet.")).toBeVisible()

  // Its badge, taken away and given back.
  await page.getByRole("button", { name: "Remove verification" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove verification" }).click()
  await expect(page.getByText(`${hostName} is no longer verified`)).toBeVisible()
  await page.getByRole("button", { name: "Verify", exact: true }).click()
  await expect(page.getByText(`${hostName} is verified`)).toBeVisible()

  // Suspended, with a reason its team is told, then reinstated.
  await page.getByRole("button", { name: "Suspend", exact: true }).click()
  const suspend = page.getByRole("alertdialog")
  await expect(suspend.getByRole("button", { name: "Suspend", exact: true })).toBeDisabled()
  await suspend.getByLabel("Why").fill("E2E: prizes were never delivered")
  await suspend.getByRole("button", { name: "Suspend", exact: true }).click()
  await expect(page.getByText(`${hostName} is suspended`)).toBeVisible()
  await expect(page.getByRole("alert").filter({ hasText: "Why it's suspended" })).toContainText(
    "E2E: prizes were never delivered"
  )
  expect(await seriousViolations(page)).toEqual([])
  await page.getByRole("button", { name: "Reinstate", exact: true }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Reinstate", exact: true }).click()
  await expect(page.getByText(`${hostName} is active again`)).toBeVisible()
  await expect(page.getByRole("button", { name: "Suspend", exact: true })).toBeVisible()
})
