import { expect, test } from "@playwright/test"

import { addPlayer, ADMIN_STATE, createTournament, latestEmail, runId, seriousViolations, signIn } from "./helpers"

// A full tournament takes a wait list. When a registered player is refunded, the first person in line
// is given the spot (a paid entry holds it for them to register and pay) and emailed. The tournament
// also shows where it's streamed.

test.use({ storageState: ADMIN_STATE })

const REGISTERED = ["Imani Brooks", "Kofi Ward"]
const WAITING = { email: "ethan.mensah@demo.baseline.local", name: "Ethan Mensah" }
const STREAM = "https://www.twitch.tv/baseline-e2e"

test("a full tournament takes a wait list, and the next person gets a spot that opens", async ({ browser, page }) => {
  const name = `E2E Wait ${runId()}`
  const { manageUrl, slug } = await createTournament(page, { name, format: "Singles", maxEntries: "2", stream: STREAM })
  await page.goto(`${manageUrl}/registrations`)
  for (const player of REGISTERED) await addPlayer(page, player)

  // The public page names the stream, and a full tournament offers the wait list.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const player = await context.newPage()
  await signIn(player, WAITING.email)
  await player.goto(`/tournaments/${slug}`)
  await expect(player.getByRole("link", { name: /Watch live on Twitch/ })).toHaveAttribute("href", STREAM)
  await expect(player.getByText("This tournament is full · 0 waiting")).toBeVisible()
  expect(await seriousViolations(player)).toEqual([])
  await player.getByRole("button", { name: "Join the wait list" }).click()
  await expect(player.getByText("You're #1 on the wait list")).toBeVisible()

  // Someone drops out: the admin refunds them.
  await page.goto(`${manageUrl}/registrations`)
  await page
    .getByRole("row", { name: new RegExp(REGISTERED[1]) })
    .getByRole("button", { name: "Refund" })
    .click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: /^Record refund/ }).click()
  await expect(dialog).toBeHidden()

  // The player in line is told, and the spot is held for them to take.
  const mail = await latestEmail(WAITING.email, new RegExp(`^A spot opened in ${name}$`))
  expect(mail.Text).toContain(`/tournaments/${slug}/register`)
  await player.reload()
  await expect(player.getByText(/A spot opened for you/)).toBeVisible()
  await expect(player.getByRole("link", { name: /Take my spot/ })).toBeVisible()
  expect(await seriousViolations(player)).toEqual([])
  await context.close()
})

test("a free tournament moves the next person in line straight in", async ({ browser, page }) => {
  const name = `E2E Free Wait ${runId()}`
  const { manageUrl, slug } = await createTournament(page, { name, format: "Singles", maxEntries: "2", fee: "0" })
  await page.goto(`${manageUrl}/registrations`)
  for (const player of REGISTERED) await addPlayer(page, player)

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const player = await context.newPage()
  await signIn(player, WAITING.email)
  await player.goto(`/tournaments/${slug}`)
  await player.getByRole("button", { name: "Join the wait list" }).click()
  await expect(player.getByText("You're #1 on the wait list")).toBeVisible()

  await page.goto(`${manageUrl}/registrations`)
  // Nothing to refund in a free tournament: the host removes them.
  const row = page.getByRole("row", { name: new RegExp(REGISTERED[0]) })
  await row.getByRole("button", { name: "Remove" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click()
  await expect(page.getByText(`${REGISTERED[0]} is removed. Their spot is open again.`)).toBeVisible()
  await expect(row.getByText("Removed", { exact: true })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  await latestEmail(WAITING.email, new RegExp(`^A spot opened: you're in ${name}$`))
  await player.reload()
  await expect(player.getByText("You're registered")).toBeVisible()
  await context.close()
})
