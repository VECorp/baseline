import { expect, test } from "@playwright/test"

import { seriousViolations } from "./helpers"

// Every public page a visitor can reach, checked against WCAG 2.1 AA.
const PAGES = [
  "/",
  "/tournaments",
  "/tournaments?mode=clay&format=doubles",
  "/tournaments?view=past",
  "/players",
  "/players/ethan-mensah",
  "/players/ethan-mensah/vs/leila-rossi",
  "/leaderboards",
  "/news",
  "/news/winter-season-starts-on-the-grass",
  "/sign-in",
  "/sign-up",
]

for (const path of PAGES) {
  test(`${path} has no serious accessibility problems`, async ({ page }) => {
    await page.goto(path)
    expect(await seriousViolations(page)).toEqual([])
  })
}

// Demo tournament links carry the month they were seeded in, so reach them the way a visitor would.
test("a finished tournament and its bracket have no serious accessibility problems", async ({ page }) => {
  // Tournaments earlier E2E runs finished in the shared dev database can push it onto a later page.
  const spring = page.getByRole("link", { name: /Spring Hard Court Open/ })
  for (let n = 1; n <= 10; n++) {
    await page.goto(`/tournaments?view=past&mode=hard&format=singles&page=${n}`)
    // The list streams in after the page loads.
    await page.locator('main a[href^="/tournaments/"]').first().waitFor()
    if (await spring.count()) break
  }
  await spring.click()
  await page.waitForURL(/\/tournaments\/spring-hard-court-open-[\w-]+$/)
  expect(await seriousViolations(page)).toEqual([])
  await page.getByRole("link", { name: "Full bracket" }).click()
  await page.waitForURL(/\/bracket$/)
  expect(await seriousViolations(page)).toEqual([])
})

test("an open tournament with a live prize has no serious accessibility problems", async ({ page }) => {
  // Filtered, so the tournaments earlier E2E runs left in the shared dev database don't push it off the list.
  await page.goto("/tournaments?mode=hard&format=doubles")
  await page.getByRole("link", { name: /Weekend Doubles Open/ }).click()
  await page.waitForURL(/\/tournaments\/weekend-doubles-open-[\w-]+$/)
  await expect(page.getByRole("region", { name: "Winning team takes" })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])
})
