import { expect, test } from "@playwright/test"

import { ADMIN_STATE, createTournament, OFFICIAL_WORKSPACE, runId } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("an admin hosts a Summoner's Rift 5v5, which players find by court surface and format", async ({ page }) => {
  // 1v1 is played on ARAM; the full game on Summoner's Rift needs five a side.
  await page.goto(`${OFFICIAL_WORKSPACE}/tournaments/new`)
  await page.getByLabel("Tournament name").fill("Mode check")
  await page.getByLabel("Format").selectOption({ label: "1v1" })
  const aram = page.getByRole("radio", { name: /^ARAM/ })
  const rift = page.getByRole("radio", { name: /^Summoner's Rift/ })
  await expect(aram).toBeChecked()
  await expect(rift).toBeDisabled()
  await expect(page.getByText("5v5 only")).toBeVisible()
  await page.getByLabel("Format").selectOption({ label: "5v5 (teams of 5)" })
  await expect(rift).toBeEnabled()

  const name = `E2E Rift ${runId()}`
  const { slug } = await createTournament(page, { name, format: "5v5 (teams of 5)", mode: "Summoner's Rift" })

  // Players see the format and mode on the tournament; the mode leads to more like it.
  await page.goto(`/tournaments/${slug}`)
  await expect(page.getByText("5v5 · teams of 5")).toBeVisible()
  await page.getByRole("link", { name: "Summoner's Rift", exact: true }).click()
  await page.waitForURL(/\/tournaments\?mode=summoners-rift$/)
  await expect(
    page.getByRole("navigation", { name: "Filter by court surface" }).getByRole("link", { name: "Summoner's Rift" })
  ).toHaveAttribute("aria-current", "page")
  // Summoner's Rift is only played 5v5, so there's no format to pick.
  await expect(page.getByRole("navigation", { name: "Filter by format" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible()

  // The old sport pages lead to the same list.
  await page.goto("/sports/league-of-legends")
  await page.waitForURL("**/tournaments")
})
