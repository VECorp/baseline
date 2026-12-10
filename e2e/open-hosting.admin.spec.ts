import { expect, test, type Page } from "@playwright/test"

import { ADMIN_STATE, JOIN_DETAILS, latestEmail, runId, seriousViolations } from "./helpers"

test.use({ storageState: ADMIN_STATE })

/** Admin > Settings > Who can host. The dev database is shared, so specs put it back to closed. */
async function setHosting(page: Page, open: boolean) {
  await page.goto("/admin/settings")
  const form = page.locator("form").filter({ has: page.getByRole("radiogroup", { name: "Who can host" }) })
  const choice = form.getByRole("radio", { name: open ? /Anyone with a confirmed email/ : /Hosts Baseline sets up/ })
  if ((await choice.getAttribute("aria-checked")) === "true") return
  await choice.click()
  await form.getByRole("button", { name: "Save" }).click()
  await expect(
    page.getByText(open ? "Anyone with a confirmed email can host" : "Only hosts you set up can host")
  ).toBeVisible()
}

test("with hosting open, a new player starts a host page and a tournament, and publishes it once an admin verifies them", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000)
  const run = runId()
  const hostName = `E2E Open Club ${run}`
  const handle = `e2e-open-club-${run}`
  await setHosting(page, true)
  expect(await seriousViolations(page)).toEqual([])
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  try {
    // Someone new signs up and confirms their email.
    const player = await context.newPage()
    const email = `host.${run}@test.baseline.local`
    await player.goto("/sign-up")
    await player.getByLabel("Name").fill("Riley Host")
    await player.getByLabel("Email").fill(email)
    await player.getByLabel("Password", { exact: true }).fill("riley-password-1")
    await player.getByRole("button", { name: "Create account" }).click()
    await player.waitForURL("**/onboarding**")
    const mail = await latestEmail(email, /Confirm your email/)
    const link = mail.Text.match(/https?:\/\/\S+verify-email\S+/)?.[0]
    expect(link).toBeTruthy()
    await player.goto(link!)

    // They start a host page from the workspace, and a tournament under it.
    await player.goto("/manage")
    await player.getByRole("link", { name: "Create a host page" }).first().click()
    await player.getByLabel("Host name").fill(hostName)
    await expect(player.getByLabel("Handle")).toHaveValue(handle)
    await expect(player.getByLabel("Available")).toBeVisible()
    await player.getByRole("button", { name: "Create host page" }).click()
    await player.waitForURL(`**/manage/${handle}`)
    await player.getByRole("link", { name: "New tournament" }).first().click()
    await player.getByLabel("Tournament name").fill(`E2E Pairs ${run}`)
    await player.getByLabel("Format").selectOption({ label: "Doubles (teams of 2)" })
    // Community hosts can charge an entry fee too (they keep half of what's left after prizes); this one is free.
    await player.getByLabel("Entry fee per player").fill("0")
    await player.getByLabel("Where to play").fill(JOIN_DETAILS)
    await player.getByLabel(/^Max (players|teams)$/).fill("8")
    await player.getByRole("button", { name: "Create draft" }).click()
    await player.waitForURL(new RegExp(`/manage/${handle}/tournaments/[0-9a-f-]{36}$`))

    // Hosting closes before they publish: only hosts Baseline verified can.
    await setHosting(page, false)
    await player.getByRole("button", { name: "Publish" }).click()
    const publish = player.getByRole("alertdialog")
    await publish.getByRole("button", { name: "Publish" }).click()
    await expect(player.getByText("Only verified hosts can create and publish tournaments right now.")).toBeVisible()
    await publish.getByRole("button", { name: "Cancel" }).click()

    // An admin finds them among the unverified hosts and verifies them.
    await page.goto("/admin/hosts?filter=unverified")
    await page.getByRole("link", { name: new RegExp(hostName) }).click()
    await page.waitForURL(`**/admin/hosts/${handle}`)
    await expect(page.getByText("Active, but not verified")).toBeVisible()
    await page.getByRole("button", { name: "Verify", exact: true }).click()
    await expect(page.getByText(`${hostName} is verified`)).toBeVisible()

    // Now it goes on the calendar.
    await player.getByRole("button", { name: "Publish" }).click()
    await player.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click()
    await expect(player.getByText("Tournament published")).toBeVisible()
    await player.goto("/me/notifications")
    await expect(player.getByText(`${hostName} is verified`)).toBeVisible()
  } finally {
    await context.close()
    await setHosting(page, false)
  }
})
