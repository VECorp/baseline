import { expect, test } from "@playwright/test"

import { seriousViolations } from "./helpers"

test("a player's profile links to their NA OP.GG page, built from their Riot ID", async ({ page }) => {
  await page.goto("/players/ethan-mensah")
  // Demo players play as "FirstLast#NA1".
  await expect(page.getByText("EthanMensah#NA1", { exact: true })).toBeVisible()
  const link = page.getByRole("link", { name: /OP\.GG/ })
  await expect(link).toHaveAttribute("href", "https://op.gg/summoners/na/EthanMensah-NA1")
  await expect(link).toHaveAttribute("target", "_blank")
  await expect(link).toHaveAttribute("rel", /noopener/)
  expect(await seriousViolations(page)).toEqual([])
})
