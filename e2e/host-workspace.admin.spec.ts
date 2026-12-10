import { expect, test, type Browser, type Page } from "@playwright/test"

import { ADMIN_STATE, latestEmail, runId, seriousViolations, signIn } from "./helpers"

test.use({ storageState: ADMIN_STATE })

// Demo players (pnpm db:seed --demo) who play tennis.
const COHOST = { email: "maya.chen@demo.baseline.local", name: "Maya Chen" }
const PLAYER = { email: "kenji.kim@demo.baseline.local", name: "Kenji Kim" }
const MAP = "https://maps.example.com/e2e-courts"

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await signIn(page, email)
  return page
}

test("a host's team runs an in-person tournament, and an invited player signs up through the email", async ({
  page,
  browser,
}) => {
  const run = runId()
  const hostName = `E2E Squad ${run}`
  const tournamentName = `E2E Open Cup ${run}`

  // An admin sets up a host page (hosting is invite-only, so admins create hosts).
  await page.goto("/manage")
  await page.getByRole("link", { name: "Create a host page" }).first().click()
  await page.getByLabel("Host name").fill(hostName)
  const handle = `e2e-squad-${run}`
  await expect(page.getByLabel("Handle")).toHaveValue(handle)
  await expect(page.getByLabel("Available")).toBeVisible()
  await page.getByLabel("About (optional)").fill("Weekly night sessions and open cups.")
  await page.getByRole("button", { name: "Create host page" }).click()
  await page.waitForURL(`**/manage/${handle}`)
  await expect(page.getByRole("heading", { name: new RegExp(hostName) })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  // Its page gets an avatar, framed in the cropper.
  await page.getByRole("link", { name: /Finish your host page/ }).click()
  await page.waitForURL(`**/manage/${handle}/settings`)
  await page.locator('input[type="file"]').first().setInputFiles("e2e/fixtures/player-photo.jpg")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Avatar saved")).toBeVisible()
  await expect(page.getByRole("button", { name: "Change avatar" })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])

  // And a co-host, who joins from their workspace.
  await page.getByRole("link", { name: "Team" }).click()
  await page.getByRole("button", { name: "Invite to team" }).click()
  const invite = page.getByRole("dialog")
  await invite.getByLabel("Player").fill(COHOST.name)
  await invite.getByRole("button", { name: new RegExp(COHOST.name) }).click()
  await invite.getByRole("button", { name: "Send invite" }).click()
  await expect(page.getByText(`Invite sent to ${COHOST.name}`)).toBeVisible()
  const team = page.getByRole("list", { name: "Team members" })
  await expect(team.getByRole("listitem").filter({ hasText: COHOST.name })).toContainText("Invited")
  expect(await seriousViolations(page)).toEqual([])

  const cohost = await signedIn(browser, COHOST.email)
  await cohost.goto("/manage")
  const teamInvite = cohost.getByRole("list", { name: "Invites" }).getByRole("listitem").filter({ hasText: hostName })
  await teamInvite.getByRole("button", { name: "Join the team" }).click()
  await cohost.waitForURL(`**/manage/${handle}`)
  await expect(cohost.getByText("You're a co-host on the team.")).toBeVisible()

  // The co-host creates a free tournament with join details, and publishes it.
  await cohost.getByRole("link", { name: "New tournament" }).first().click()
  await cohost.getByLabel("Tournament name").fill(tournamentName)
  await cohost.getByLabel("Format").selectOption({ label: "Singles" })
  // Community hosts can charge an entry fee too (they keep half of what's left after prizes); this one is free.
  await cohost.getByLabel("Entry fee per player").fill("0")
  await cohost.getByLabel("Where to play").fill(`Play at the E2E courts (${MAP}) and check in at the front desk.`)
  await cohost.getByLabel(/^Max players$/).fill("8")
  await cohost.getByLabel("Other prizes (optional)").fill("Champion's jersey")
  await cohost.getByRole("button", { name: "Create draft" }).click()
  await cohost.waitForURL(new RegExp(`/manage/${handle}/tournaments/[0-9a-f-]{36}$`))
  const manageUrl = new URL(cohost.url()).pathname
  const tournamentId = manageUrl.split("/").pop()!
  await expect(cohost.getByText("Registered players see this on the tournament page and in their email.")).toBeVisible()
  await cohost.getByRole("button", { name: "Publish" }).click()
  await cohost.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click()
  await expect(cohost.getByText("Tournament published")).toBeVisible()

  // They invite a player, who's emailed a link to sign up.
  await cohost.goto(`${manageUrl}/registrations`)
  await cohost.getByRole("button", { name: "Invite players" }).click()
  const invitePlayer = cohost.getByRole("dialog")
  await invitePlayer.getByLabel("Player").fill(PLAYER.name)
  await invitePlayer.getByRole("button", { name: new RegExp(PLAYER.name) }).click()
  await invitePlayer.getByRole("button", { name: "Send invite" }).click()
  await expect(cohost.getByText(`Invite sent to ${PLAYER.name}`)).toBeVisible()
  await invitePlayer.getByRole("button", { name: "Done" }).click()
  await expect(cohost.getByRole("region", { name: "Invited" })).toContainText(PLAYER.name)
  expect(await seriousViolations(cohost)).toEqual([])

  const mail = await latestEmail(PLAYER.email, new RegExp(`^${hostName} invited you to ${tournamentName}$`))
  const link = mail.Text.match(/https?:\/\/\S+\/tournaments\/\S+\/register/)?.[0]
  expect(link).toBeTruthy()

  // The player follows the link, signs up, and only now sees where to play.
  const player = await signedIn(browser, PLAYER.email)
  await player.goto(new URL(link!).pathname)
  await player.getByRole("button", { name: "Register" }).click()
  await expect(player.getByRole("heading", { name: "You're in!" })).toBeVisible({ timeout: 20_000 })
  const slug = new URL(link!).pathname.split("/")[2]
  await player.goto(`/tournaments/${slug}`)
  await expect(player.getByText(`Hosted by ${hostName}`)).toBeVisible()
  await expect(player.getByText("Champion's jersey")).toBeVisible()
  const joinDetails = player.getByRole("region", { name: "Where to play" })
  await expect(joinDetails.getByRole("link", { name: MAP })).toHaveAttribute("href", MAP)
  const confirmation = await latestEmail(PLAYER.email, new RegExp(`^You're in: ${tournamentName}$`))
  expect(confirmation.Text).toContain(MAP)

  // Someone who isn't in doesn't get the details.
  await cohost.context().clearCookies()
  await cohost.goto(`/tournaments/${slug}`)
  await expect(cohost.getByText("Registered players get the court details")).toBeVisible()
  await expect(cohost.getByText(MAP)).toHaveCount(0)

  // The host sees them signed up.
  await signIn(cohost, COHOST.email)
  await cohost.goto(`${manageUrl}/registrations`)
  await expect(cohost.getByRole("region", { name: "Invited" })).toContainText("Signed up")

  // Old admin links lead to the tournament's place in its host's workspace.
  await page.goto(`/admin/tournaments/${tournamentId}/payouts`)
  await page.waitForURL(`**/manage/${handle}/tournaments/${tournamentId}/prizes`)
  await expect(page.getByRole("heading", { name: tournamentName })).toBeVisible()

  // The co-host leaves the team, and the workspace is closed to them.
  await cohost.goto(`/manage/${handle}/members`)
  await cohost.getByRole("button", { name: "Leave" }).click()
  await cohost.getByRole("alertdialog").getByRole("button", { name: "Leave" }).click()
  await cohost.waitForURL("**/manage")
  await cohost.goto(`/manage/${handle}`)
  await expect(cohost.getByRole("heading", { name: "Lost in the fog" })).toBeVisible()

  await Promise.all([cohost.context().close(), player.context().close()])
})
