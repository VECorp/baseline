import { expect, test } from "@playwright/test"

import { runId, seriousViolations } from "./helpers"

// Against the fake Riot (e2e/fake-riot-server.ts): "RankedDiamond" is Diamond II, 42 LP, 30W 20L,
// "Nobody..." has no account, and everyone's top champions are Ahri, Zed and Lux.

test("a player's real rank, record and top champions come from Riot", async ({ page }) => {
  const run = runId()
  const riotId = `RankedDiamond#${run.slice(-5)}`
  await page.goto("/sign-up")
  await page.getByLabel("Name").fill("Jamie Fox")
  await page.getByLabel("Email").fill(`jamie.${run}@test.baseline.local`)
  await page.getByLabel("Password", { exact: true }).fill("jamie-password-1")
  await page.getByRole("button", { name: "Create account" }).click()
  await page.waitForURL("**/onboarding**")
  await page.getByLabel("Full name").fill("Jamie Fox")
  await page.getByLabel("Birth date").fill("1997-06-21")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.getByRole("button", { name: "Skip for now" }).click()
  await page.waitForURL("**/onboarding?step=3")

  // A Riot ID Riot doesn't know is caught as a typo.
  await page.getByLabel("Riot ID").fill(`Nobody#${run.slice(-5)}`)
  await page.getByRole("group", { name: "Rank" }).getByRole("button", { name: "Silver" }).click()
  await page.getByRole("group", { name: "Main role" }).getByRole("button", { name: "Mid" }).click()
  await page.getByLabel("Started playing in").selectOption("2017")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText(/Riot doesn't know that Riot ID/).first()).toBeVisible()

  // Their real Solo/Duo rank replaces the Silver they picked.
  await page.getByLabel("Riot ID").fill(riotId)
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=4")
  await page.getByRole("button", { name: "Finish" }).click()
  await page.waitForURL("**/me?welcome=1")

  await page.goto("/me/profile", { waitUntil: "networkidle" })
  await expect(page.getByText("From Riot: Diamond II")).toBeVisible()
  await expect(page.getByRole("group", { name: "Rank" }).getByRole("button", { name: "Diamond" })).toBeDisabled()
  const handle = await page.getByLabel("Handle").inputValue()

  await page.goto(`/players/${handle}`)
  await expect(page.getByText("Diamond II", { exact: true })).toBeVisible()
  await expect(page.getByText("42 LP")).toBeVisible()
  await expect(page.getByText(/30W 20L · 60% win rate/)).toBeVisible()
  const champions = page.getByRole("list", { name: "Most played champions" })
  for (const name of ["Ahri", "Zed", "Lux"]) await expect(champions.getByText(name, { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: /OP\.GG/ })).toHaveAttribute(
    "href",
    `https://op.gg/summoners/na/${encodeURIComponent(riotId.replace("#", "-"))}`
  )
  expect(await seriousViolations(page)).toEqual([])
})
