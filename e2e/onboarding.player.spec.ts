import { expect, test } from "@playwright/test"

import { latestEmail, runId } from "./helpers"

test("a new player signs up, builds their card and confirms their email", async ({ page }) => {
  const run = runId()
  const email = `casey.${run}@test.baseline.local`
  await page.goto("/sign-up")
  await page.getByLabel("Name").fill("Casey Morgan")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill("casey-password-1")
  await page.getByRole("button", { name: "Create account" }).click()
  await page.waitForURL("**/onboarding**")

  // 1. Basics
  await page.getByLabel("Full name").fill("Casey Morgan")
  await page.getByLabel("Birth date").fill("1996-04-12")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=2")

  // 2. Photo, cropped to the card
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/player-photo.jpg")
  await page.getByRole("dialog").getByRole("button", { name: "Use photo" }).click()
  await page.waitForURL("**/onboarding?step=3")

  // 3. Their tennis: NTRP rating, the hand they play with, their backhand and when they started.
  await page.getByRole("group", { name: "NTRP rating" }).getByRole("button", { name: "3.5" }).click()
  await page.getByRole("group", { name: "Plays" }).getByRole("button", { name: "Left-handed" }).click()
  await page.getByRole("group", { name: "Backhand" }).getByRole("button", { name: "One-handed" }).click()
  await page.getByLabel("Started playing in").selectOption("2019")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=4")

  // 4. Card style
  await page.getByLabel("Nickname or tagline").fill("Showtime")
  await page.getByRole("radio", { name: "Gold" }).click()
  await page.getByRole("button", { name: "Finish" }).click()
  await page.waitForURL("**/me?welcome=1")
  await expect(page.getByRole("article", { name: "Casey Morgan's player card" })).toBeVisible()

  // Until an admin approves the card, it says so.
  await expect(page.getByRole("alert").filter({ hasText: "Waiting for approval" })).toBeVisible()

  // The tennis details were saved.
  await page.goto("/me/profile", { waitUntil: "networkidle" })
  await expect(page.getByRole("group", { name: "Backhand" }).getByRole("button", { name: "One-handed" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )

  // The confirmation link from the welcome email verifies the address.
  const mail = await latestEmail(email, /Confirm your email/)
  const link = mail.Text.match(/https?:\/\/\S+verify-email\S+/)?.[0]
  expect(link).toBeTruthy()
  const response = await page.goto(link!)
  expect(response?.ok()).toBe(true)
})

test("a new player can skip the photo and still finish their card", async ({ page }) => {
  const run = runId()
  await page.goto("/sign-up")
  await page.getByLabel("Name").fill("Riley Park")
  await page.getByLabel("Email").fill(`riley.${run}@test.baseline.local`)
  await page.getByLabel("Password", { exact: true }).fill("riley-password-1")
  await page.getByRole("button", { name: "Create account" }).click()
  await page.waitForURL("**/onboarding**")

  await page.getByLabel("Full name").fill("Riley Park")
  await page.getByLabel("Birth date").fill("1999-08-03")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=2")

  // The photo is optional.
  await page.getByRole("button", { name: "Skip for now" }).click()
  await page.waitForURL("**/onboarding?step=3")
  await page.getByRole("group", { name: "NTRP rating" }).getByRole("button", { name: "3.0" }).click()
  await page.getByRole("group", { name: "Plays" }).getByRole("button", { name: "Right-handed" }).click()
  await page.getByRole("group", { name: "Backhand" }).getByRole("button", { name: "Two-handed" }).click()
  await page.getByLabel("Started playing in").selectOption("2021")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/onboarding?step=4")
  await page.getByRole("button", { name: "Finish" }).click()
  await page.waitForURL("**/me?welcome=1")

  // A complete card without a photo, and nothing left to finish.
  await expect(page.getByRole("article", { name: "Riley Park's player card" })).toBeVisible()
  await expect(page.getByText("Finish setting up your profile")).toHaveCount(0)
})
