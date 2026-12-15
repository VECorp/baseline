import { devices, expect, test, type Page } from "@playwright/test"

import { signIn } from "./helpers"

// Find a partner: a player searches nearby players by ZIP code, asks one to
// play, and both see each other's contact details once the other says yes.

const ASKER = { name: "Ethan Mensah", email: "ethan.mensah@demo.baseline.local" }
// Listed near 90210 by the demo data (scripts/seed-demo-partners.ts).
const LISTED = { name: "Maya Chen", email: "maya.chen@demo.baseline.local" }

/** Takes back requests a failed earlier run left waiting, so this run starts clean. */
async function cancelOpenRequests(page: Page) {
  await page.goto("/partners?tab=requests")
  await page
    .getByRole("tablist")
    .or(page.getByRole("navigation", { name: "Find a partner" }))
    .waitFor()
  const cancel = page.getByRole("button", { name: "Cancel request" })
  while (await cancel.count()) {
    await cancel.first().click()
    await expect(page.getByText("Request canceled.").first()).toBeVisible()
  }
}

test("a player finds someone nearby, asks them to play, and they swap contact details once accepted", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000)
  await signIn(page, ASKER.email)
  await cancelOpenRequests(page)

  // They list themselves.
  await page.goto("/partners?tab=listing")
  await page.getByLabel("Your ZIP code").fill("90210")
  for (const option of ["Singles", "Weekend mornings"]) {
    const chip = page.getByRole("button", { name: option, exact: true })
    if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click()
  }
  const save = page.getByRole("button", { name: /^(List me|Save)$/ })
  await save.click()
  await expect(page.getByText(/You're listed|Your listing is hidden/)).toBeVisible()

  // They search near their ZIP code: closest first, rounded distances.
  await page.goto("/partners")
  await expect(page.getByLabel("Near ZIP code")).toHaveValue("90210")
  const maya = page.getByRole("article").filter({ hasText: LISTED.name })
  await expect(maya).toBeVisible()
  await expect(maya.getByText(/mi$/)).toBeVisible()
  await expect(page.getByRole("article").filter({ hasText: ASKER.name })).toHaveCount(0)

  // Filters narrow it down.
  await page.getByLabel("To play").selectOption("doubles")
  await expect(page.getByRole("article").filter({ hasText: "Sofia Garcia" })).toBeVisible()
  await expect(maya).toHaveCount(0)
  await page.getByLabel("To play").selectOption("")
  await expect(maya).toBeVisible()

  // They ask Maya to play.
  await maya.getByRole("button", { name: "Ask to play" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("When (optional)").fill("Saturday 9am")
  await dialog.getByLabel("Message (optional)").fill("Up for a hit at the park?")
  await dialog.getByRole("button", { name: "Send request" }).click()
  await expect(maya.getByRole("button", { name: "Asked" })).toBeDisabled()

  // Waiting: no contact details yet.
  await page.goto("/partners?tab=requests")
  const sent = page
    .getByRole("listitem")
    .filter({ hasText: `You asked ${LISTED.name}` })
    .first()
  await expect(sent.getByText("Waiting")).toBeVisible()
  await expect(sent.getByText(LISTED.email)).toHaveCount(0)

  // Maya, on her phone, says yes.
  const other = await browser.newContext({ ...devices["Pixel 7"] })
  const mayaPage = await other.newPage()
  await signIn(mayaPage, LISTED.email)
  await mayaPage.goto("/partners?tab=requests")
  await expect(mayaPage.getByRole("link", { name: /^Requests \(\d+\)$/ })).toBeVisible()
  const received = mayaPage
    .getByRole("listitem")
    .filter({ hasText: `${ASKER.name} asked you to play` })
    .first()
  await expect(received.getByText("Saturday 9am · Up for a hit at the park?")).toBeVisible()
  await received.getByRole("button", { name: "Say yes" }).click()
  await expect(received.getByText("Said yes")).toBeVisible()
  await expect(received.getByRole("link", { name: ASKER.email })).toBeVisible()
  await other.close()

  // Now Ethan sees how to reach her.
  await page.reload()
  const accepted = page
    .getByRole("listitem")
    .filter({ hasText: `You asked ${LISTED.name}` })
    .first()
  await expect(accepted.getByText("Said yes")).toBeVisible()
  await expect(accepted.getByRole("link", { name: LISTED.email })).toBeVisible()
})
