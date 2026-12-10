import { expect, test } from "@playwright/test"

import { seriousViolations, signIn } from "./helpers"

// "Continue with Google" shows when Google is set up (playwright.config.ts gives the dev server dummy
// credentials). The specs follow it as far as Google's sign-in page, which is stubbed.

for (const path of ["/sign-in", "/sign-up"]) {
  test(`${path} offers Continue with Google and sends the player to Google`, async ({ page }) => {
    await page.route("https://accounts.google.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Google sign-in</title><p>Google</p>" })
    )
    await page.goto(path)
    const button = page.getByRole("button", { name: "Continue with Google" })
    await expect(button).toBeVisible()
    // The password form is still there.
    await expect(page.getByLabel("Email")).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])

    await button.click()
    await page.waitForURL(/^https:\/\/accounts\.google\.com\//)
    const url = new URL(page.url())
    expect(url.searchParams.get("client_id")).toBe("e2e-google-client-id")
    expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/auth\/callback\/google$/)
  })
}

test("a Google sign-in that didn't go through says why, and what to do", async ({ page }) => {
  await page.goto("/sign-in?error=account_not_linked")
  await expect(page.getByText(/There's already a Baseline account with this email/)).toBeVisible()
  await expect(page.getByText(/link Google from Edit profile/)).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  await page.goto(
    `/sign-in?error=BANNED_USER&error_description=${encodeURIComponent("This account is banned: Smurfing")}`
  )
  await expect(page.getByText("This account is banned: Smurfing")).toBeVisible()
  await expect(page.getByRole("link", { name: "Appeal this ban" })).toHaveAttribute("href", "/appeal")

  await page.goto("/sign-up?error=access_denied")
  await expect(page.getByText("Google sign-in was canceled.")).toBeVisible()
})

test("a signed-in player links Google from Edit profile", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Google sign-in</title><p>Google</p>" })
  )
  await signIn(page, "maya.chen@demo.baseline.local")
  await page.goto("/me/profile")
  const methods = page.getByText("Sign-in methods").locator("xpath=ancestor::*[@data-slot='card'][1]")
  await expect(methods.getByText("maya.chen@demo.baseline.local")).toBeVisible()
  await expect(methods.getByText("Email and password")).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  await methods.getByRole("button", { name: "Link Google" }).click()
  await page.waitForURL(/^https:\/\/accounts\.google\.com\//)
  const url = new URL(page.url())
  expect(url.searchParams.get("client_id")).toBe("e2e-google-client-id")
  expect(url.searchParams.get("redirect_uri")).toMatch(/\/api\/auth\/callback\/google$/)
})
