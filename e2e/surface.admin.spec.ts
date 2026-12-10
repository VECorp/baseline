import { expect, test } from "@playwright/test"

import { ADMIN_STATE, createTournament, DOUBLES_OPTION, OFFICIAL_WORKSPACE, runId } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("an admin hosts a clay doubles cup, which players find by court surface and format", async ({ page }) => {
  // Every court surface is played in singles and doubles, and the first one is picked by itself.
  await page.goto(`${OFFICIAL_WORKSPACE}/tournaments/new`)
  await page.getByLabel("Tournament name").fill("Surface check")
  await page.getByLabel("Format").selectOption({ label: "Singles" })
  await expect(page.getByRole("radio", { name: /^Hard/ })).toBeChecked()
  await page.getByLabel("Format").selectOption({ label: DOUBLES_OPTION })
  await expect(page.getByRole("radio", { name: /^Clay/ })).toBeEnabled()
  await expect(page.getByRole("radio", { name: /^Grass/ })).toBeEnabled()

  const name = `E2E Clay ${runId()}`
  const { slug } = await createTournament(page, { name, format: "Doubles", mode: "Clay" })

  // Players see the format and surface on the tournament, played in person; the surface leads to more like it.
  await page.goto(`/tournaments/${slug}`)
  await expect(page.getByText("Doubles · teams of 2")).toBeVisible()
  await expect(page.getByText("In person")).toBeVisible()
  await page.getByRole("link", { name: "Clay", exact: true }).click()
  await page.waitForURL(/\/tournaments\?mode=clay$/)
  await expect(
    page.getByRole("navigation", { name: "Filter by court surface" }).getByRole("link", { name: "Clay" })
  ).toHaveAttribute("aria-current", "page")
  await page.getByRole("navigation", { name: "Filter by format" }).getByRole("link", { name: "Doubles" }).click()
  await page.waitForURL(/\/tournaments\?mode=clay&format=doubles$/)
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible()

  // The old sport pages lead to the same list.
  await page.goto("/sports/tennis")
  await page.waitForURL("**/tournaments")
})
