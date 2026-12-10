import { expect, test } from "@playwright/test"

test("anyone can find a player, compare two players and check the leaderboards", async ({ page }) => {
  await page.goto("/players")
  await page.getByLabel("Search players by name").fill("Leila")
  const card = page.getByRole("article", { name: "Leila Rossi's player card" })
  await expect(card).toBeVisible()
  await card.click()
  await page.waitForURL("**/players/leila-rossi")
  await expect(page.getByRole("heading", { name: "Leila Rossi", level: 1 })).toBeVisible()
  await expect(page.getByRole("heading", { name: "League of Legends", level: 2 })).toBeVisible()

  // Head-to-head from the player picker.
  await page.getByLabel("Compare with another player").fill("Ethan")
  await page.getByRole("option", { name: /Ethan Mensah/ }).click()
  await page.waitForURL("**/players/leila-rossi/vs/ethan-mensah")
  await expect(page.getByRole("heading", { name: "Head-to-head" })).toBeVisible()

  // Rankings, overall (the default board) and by format, then a stat board, kept in the URL.
  await page.goto("/leaderboards")
  const boards = page.getByRole("navigation", { name: "Ranking" })
  await expect(boards.getByRole("link", { name: "Rankings" })).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("table", { name: "Rankings" })).toBeVisible()
  await page.getByText("How points work").click()
  await expect(page.getByRole("table", { name: "What winning is worth" })).toBeVisible()
  await page.getByRole("navigation", { name: "Format" }).getByRole("link", { name: "2v2" }).click()
  await page.waitForURL("**/leaderboards?format=2v2")
  await expect(page.getByRole("table", { name: "Rankings" }).or(page.getByText("No ranking points yet"))).toBeVisible()
  await boards.getByRole("link", { name: /titles/i }).click()
  await page.waitForURL(/metric=titles/)
  expect(page.url()).not.toContain("format=")
  await expect(page.getByRole("table").or(page.getByText("Nobody here yet"))).toBeVisible()
})
