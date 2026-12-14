import { expect, test } from "@playwright/test"

import { ADMIN_STATE, runId, seriousViolations } from "./helpers"

test.use({ storageState: ADMIN_STATE })

test("an admin writes a story with a photo, publishes it to the home page, then deletes it", async ({ page }) => {
  const title = `E2E story ${runId()}`

  await page.goto("/admin/news")
  await expect(page.getByRole("heading", { name: "News", level: 1 })).toBeVisible()
  await page.getByRole("link", { name: "Write a story" }).first().click()
  await page.waitForURL("**/admin/news/new")

  // The headline and summary are required.
  await page.getByRole("button", { name: "Save draft" }).click()
  await expect(page.getByText("Add a headline")).toBeVisible()

  await page.getByLabel("Headline").fill(title)
  await page.getByLabel("Summary").fill("A short line for the home page.")
  await page.getByLabel("Story").fill("First paragraph.\n\nSecond paragraph.")
  await page.getByRole("button", { name: "Save draft" }).click()
  await page.waitForURL(/\/admin\/news\/[0-9a-f-]{36}$/)
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  // A draft isn't on the site.
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-")
  const draft = await page.request.get(`/news/${slug}`)
  expect(draft.status()).toBe(404)

  // A photo, framed in the cropper.
  await page.locator('input[type="file"]').first().setInputFiles("e2e/fixtures/player-photo.jpg")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Photo saved")).toBeVisible()
  await expect(page.getByRole("button", { name: "Change photo" })).toBeVisible()

  await page.getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText(/Published\. It's on the home page now/)).toBeVisible()

  // Newest first: it leads the home page.
  await page.goto("/")
  const latest = page.getByRole("region", { name: "Latest news" })
  await expect(latest.getByRole("link").filter({ hasText: title })).toBeVisible()
  await latest.getByRole("link", { name: title }).click()
  await page.waitForURL(`**/news/${slug}`)
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible()
  await expect(page.getByText("Second paragraph.")).toBeVisible()
  await expect(page.locator("article img")).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  // Deleted, it's gone from the site.
  await page.goto("/admin/news")
  await page.getByRole("link", { name: title }).click()
  await page.getByRole("button", { name: "Delete" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete story" }).click()
  await page.waitForURL("**/admin/news")
  await expect(page.getByRole("link", { name: title })).toHaveCount(0)
  expect((await page.request.get(`/news/${slug}`)).status()).toBe(404)
})
