import { expect, test, type Browser, type Page } from "@playwright/test"

import { ADMIN, ADMIN_STATE, createTournament, latestEmail, runId, seriousViolations, signIn } from "./helpers"

// Entry fees paid by hand: the admin turns on Zelle, Venmo, Cash App and PayPal,
// a player reserves a spot and sends the fee with the tournament and a payment
// code in the memo, and the admin confirms it arrived. Only then is the player
// registered. E2E shares the dev database, so the spec turns every way to pay
// off again when it's done.

const PAYS = { email: "imani.brooks@demo.baseline.local", name: "Imani Brooks" }
const NEVER_PAYS = { email: "kofi.ward@demo.baseline.local", name: "Kofi Ward" }
const ZELLE = { recipient: "pay@baseline.local", name: "Baseline Payments" }
const PAYPAL = "baselinepay"
const VENMO = "baseline-tour"
const CASHTAG = "BaselineTour"
const ALL = "Zelle, Venmo, Cash App or PayPal"

async function asAdmin(browser: Browser) {
  const context = await browser.newContext({ storageState: ADMIN_STATE, viewport: { width: 1440, height: 900 } })
  return { context, page: await context.newPage() }
}

/** Turns every way to pay on (with their details) or off, under Admin > Settings. */
async function setWaysToPay(page: Page, on: boolean) {
  await page.goto("/admin/settings")
  const form = page.locator("form").filter({ has: page.getByLabel("PayPal.Me name") })
  for (const name of ["Zelle", "Venmo", "Cash App", "PayPal"]) {
    const toggle = form.getByRole("switch", { name })
    if ((await toggle.isChecked()) !== on) await toggle.click()
  }
  if (on) {
    await form.getByLabel("Email or U.S. mobile number").fill(ZELLE.recipient)
    await form.getByLabel("Name shown in Zelle").fill(ZELLE.name)
    await form.getByLabel("Venmo username").fill(VENMO)
    await form.getByLabel("$Cashtag").fill(CASHTAG)
    await form.getByLabel("PayPal.Me name").fill(PAYPAL)
  }
  const save = form.getByRole("button", { name: "Save" })
  if (await save.isEnabled()) {
    await save.click()
    await expect(page.getByText(on ? `Players can pay by ${ALL}` : "Paying entry fees by hand is off")).toBeVisible()
  }
}

/** Reserves a spot in a paid tournament, to pay by hand. Returns the payment code from the memo. */
async function reserveSpot(page: Page, slug: string) {
  await page.goto(`/tournaments/${slug}/register`)
  // Development also has the test card checkout, so players choose.
  await page.getByRole("radio", { name: new RegExp(`^${ALL}`) }).click()
  await page.getByRole("button", { name: "Reserve my spot" }).click()
  await page.waitForURL(`**/me/tournaments/${slug}`)
  await expect(page.getByText("Pay $10 to finish registering")).toBeVisible()
  const memo = await page.getByRole("textbox", { name: "Memo", exact: true }).first().inputValue()
  return memo.split(" - ").at(-1) ?? ""
}

test.afterAll(async ({ browser }) => {
  const admin = await asAdmin(browser)
  await setWaysToPay(admin.page, false)
  await admin.context.close()
})

test("a player sends the fee by Zelle and is registered once the admin confirms it", async ({ page, browser }) => {
  const name = `E2E Zelle ${runId()}`
  const admin = await asAdmin(browser)
  await setWaysToPay(admin.page, true)
  expect(await seriousViolations(admin.page)).toEqual([])
  const { manageUrl, slug } = await createTournament(admin.page, { name, format: "Singles" })

  // The player reserves a spot and sees where to send the fee, with a code for the memo.
  await signIn(page, PAYS.email)
  const code = await reserveSpot(page, slug)
  expect(code).toMatch(/^BT-[2-9A-HJKMNP-Z]{6}$/)
  // The memo names the tournament, so the admin knows what the money is for.
  await expect(page.getByRole("textbox", { name: "Memo", exact: true }).first()).toHaveValue(`${name} - ${code}`)
  await expect(page.getByRole("textbox", { name: "Zelle email or phone", exact: true })).toHaveValue(ZELLE.recipient)
  await expect(page.getByText(`Zelle shows it as ${ZELLE.name}.`)).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  // PayPal opens with the fee filled in.
  await page.getByRole("tab", { name: "PayPal" }).click()
  await expect(page.getByRole("link", { name: "Open PayPal" })).toHaveAttribute(
    "href",
    `https://paypal.me/${PAYPAL}/10USD`
  )
  // Venmo opens with the fee and the memo filled in; Cash App with the fee.
  await page.getByRole("tab", { name: "Venmo" }).click()
  await expect(page.getByRole("link", { name: "Open Venmo" })).toHaveAttribute(
    "href",
    `https://venmo.com/${VENMO}?${new URLSearchParams({ txn: "pay", amount: "10", note: `${name} - ${code}` })}`
  )
  await page.getByRole("tab", { name: "Cash App" }).click()
  await expect(page.getByRole("link", { name: "Open Cash App" })).toHaveAttribute(
    "href",
    `https://cash.app/$${CASHTAG}/10`
  )
  expect(await seriousViolations(page)).toEqual([])
  await page.getByRole("tab", { name: "Zelle" }).click()

  // The reservation email has the same details.
  const mail = await latestEmail(PAYS.email, new RegExp(`^Pay \\$10 to finish registering for ${name}$`))
  expect(mail.Text).toContain(`${name} - ${code}`)
  expect(mail.Text).toContain(ZELLE.recipient)
  expect(mail.Text).toContain(`https://cash.app/$${CASHTAG}/10`)

  // They send it from a parent's account and say so.
  await page.getByLabel("Name on your Zelle account").fill("Grace Brooks")
  await page.getByRole("tabpanel", { name: "Zelle" }).getByRole("button", { name: "I've sent $10" }).click()
  await expect(page.getByText("Payment sent", { exact: true })).toBeVisible()
  await expect(page.getByText("Grace Brooks")).toBeVisible()
  await page.goto(`/tournaments/${slug}`)
  await expect(page.getByText("Payment sent. The organizers are checking it.")).toBeVisible()

  // The admin finds it in their Zelle and confirms it.
  await admin.page.goto("/admin/payments")
  await expect(admin.page.getByRole("link", { name: /^Payments, \d+ to do$/ })).toBeVisible()
  const row = admin.page
    .getByRole("region", { name: /^Payments to confirm/ })
    .getByRole("listitem")
    .filter({ hasText: code })
  await expect(row).toContainText(PAYS.name)
  await expect(row).toContainText("from Grace Brooks")
  expect(await seriousViolations(admin.page)).toEqual([])
  await row.getByRole("button", { name: "Confirm", exact: true }).click()
  await expect(admin.page.getByText(`${PAYS.name} is in`)).toBeVisible()
  await expect(row).toBeHidden()

  // Now they're registered.
  await page.goto(`/me/tournaments/${slug}`)
  await expect(page.getByText("You're registered")).toBeVisible()
  await expect(page.getByText(/^Paid \$10 by Zelle on /)).toBeVisible()
  await latestEmail(PAYS.email, new RegExp(`^You're in: ${name}$`))
  await admin.page.goto(`${manageUrl}/registrations`)
  const registration = admin.page.getByRole("row", { name: new RegExp(PAYS.name) })
  await expect(registration.getByRole("cell", { name: "Confirmed" })).toBeVisible()
  await expect(registration.getByRole("cell", { name: "$10 Zelle" })).toBeVisible()
  await admin.context.close()
})

test("a payment the admin can't find: the player asks again, and the admin lets them in free", async ({
  page,
  browser,
}) => {
  const name = `E2E Not Received ${runId()}`
  const admin = await asAdmin(browser)
  await setWaysToPay(admin.page, true)
  const { slug } = await createTournament(admin.page, { name, format: "Singles" })

  await signIn(page, NEVER_PAYS.email)
  const code = await reserveSpot(page, slug)
  await page.getByRole("tab", { name: "Venmo" }).click()
  await page.getByRole("tabpanel", { name: "Venmo" }).getByRole("button", { name: "I've sent $10" }).click()
  await expect(page.getByText("Payment sent", { exact: true })).toBeVisible()

  // Nothing came in, so the admin releases the spot with a note.
  await admin.page.goto("/admin/payments")
  const row = admin.page.getByRole("listitem").filter({ hasText: code })
  await expect(row).toContainText("Venmo")
  await row.getByRole("button", { name: "Not received" }).click()
  const dialog = admin.page.getByRole("alertdialog")
  await expect(dialog).toContainText(`couldn't find their $10 payment (code ${code})`)
  await dialog.getByLabel(/^Note to Kofi/).fill("Nothing came in from Kofi Ward.")
  await dialog.getByRole("button", { name: "Release their spot" }).click()
  await expect(admin.page.getByText(`${NEVER_PAYS.name}'s spot was released`)).toBeVisible()

  // The player finds out by email and in their account, with the note.
  const mail = await latestEmail(NEVER_PAYS.email, new RegExp(`^We couldn't find your payment for ${name}$`))
  expect(mail.Text).toContain("Nothing came in from Kofi Ward.")
  await page.reload()
  await expect(page.getByText("We couldn't find your payment")).toBeVisible()
  await expect(page.getByText("Nothing came in from Kofi Ward.")).toBeVisible()
  await expect(page.getByRole("link", { name: /^Notifications, (\d|9\+) new$/ })).toBeVisible()

  // They did send it, from another account: they ask the admin to check again.
  await page.getByRole("button", { name: "I did send it" }).click()
  await page.getByLabel("Name on your Venmo account").fill("Ama Ward")
  await page.getByLabel("Note for the organizers (optional)").fill("Sent from my sister's Venmo, Ama Ward.")
  expect(await seriousViolations(page)).toEqual([])
  await page.getByRole("button", { name: "Ask them to check again" }).click()
  await expect(page.getByText("Payment sent", { exact: true })).toBeVisible()
  await expect(page.getByText("Sent from my sister's Venmo, Ama Ward.")).toBeVisible()

  // The admin hears about it, sees the note, and lets them in free.
  await latestEmail(ADMIN.email, new RegExp(`^Check ${NEVER_PAYS.name}'s payment for ${name} again$`))
  await admin.page.goto("/admin/payments")
  const again = admin.page.getByRole("listitem").filter({ hasText: code })
  await expect(again).toContainText("Asked again")
  await expect(again).toContainText("Their note: Sent from my sister's Venmo, Ama Ward.")
  await again.getByRole("button", { name: "Accept for free" }).click()
  await admin.page.getByRole("alertdialog").getByRole("button", { name: "Accept for free" }).click()
  await expect(admin.page.getByText(`${NEVER_PAYS.name} is in, free`)).toBeVisible()
  await admin.context.close()

  // They're in, and every update is in their notifications.
  await page.reload()
  await expect(page.getByText("You're registered")).toBeVisible()
  await expect(page.getByText("The organizers waived your entry fee.")).toBeVisible()
  await page.getByRole("link", { name: /^Notifications, (\d|9\+) new$/ }).click()
  await page.waitForURL("**/me/notifications")
  const inbox = page.getByRole("list").filter({ hasText: name })
  await expect(inbox.getByRole("listitem").first()).toContainText(`You're in: ${name}`)
  await expect(inbox).toContainText(`We couldn't find your payment for ${name}`)
  await expect(inbox).toContainText(`Pay $10 to keep your spot in ${name}`)
  expect(await seriousViolations(page)).toEqual([])
  // Opening the list marks them seen.
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible()
})
