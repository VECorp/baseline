import AxeBuilder from "@axe-core/playwright"
import { expect, type Page } from "@playwright/test"

export const ADMIN = { name: "E2E Admin", email: "e2e-admin@test.baseline.local", password: "e2e-admin-password-1" }
export const ADMIN_STATE = "e2e/.auth/admin.json"
/** Seeded demo players (pnpm db:seed --demo) share this password. */
export const DEMO_PASSWORD = "demo-password"
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:3612"

/** A short unique suffix so every run creates fresh tournaments and accounts. */
export const runId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

export async function signIn(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/sign-in")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"))
}

/** Baseline's own host, whose tournaments admins run in its workspace. */
export const OFFICIAL_WORKSPACE = "/manage/baseline"

/** Where every e2e tournament is played. */
export const JOIN_DETAILS = "E2E Tennis Club, courts 1 and 2. Check in at the front desk 15 minutes before the start."

/** How the format picker lists doubles. */
export const DOUBLES_OPTION = "Doubles (teams of 2)"

/** Creates and publishes a Baseline tournament as an admin; returns its workspace URL and public slug. */
export async function createTournament(
  page: Page,
  {
    name,
    format,
    mode,
    maxEntries = "8",
    fee = "10",
    stream,
  }: {
    name: string
    /** As the format picker lists it, "Singles" or "Doubles". */
    format: string
    /** Default: the format's first court surface, which the form picks by itself. */
    mode?: string
    maxEntries?: string
    fee?: string
    /** A Twitch link where everyone can watch. */
    stream?: string
  }
) {
  await page.goto(`${OFFICIAL_WORKSPACE}/tournaments/new`)
  await page.getByLabel("Tournament name").fill(name)
  await page.getByLabel("Format").selectOption({ label: format === "Doubles" ? DOUBLES_OPTION : format })
  if (mode) await page.getByRole("radio", { name: new RegExp(`^${mode}`) }).check()
  await page.getByLabel("Where to play").fill(JOIN_DETAILS)
  if (stream) await page.getByLabel("Stream link (optional)").fill(stream)
  await page.getByLabel(/^Max (players|teams)$/).fill(maxEntries)
  await page.getByLabel("Entry fee per player").fill(fee)
  await page.getByRole("button", { name: "Create draft" }).click()
  await page.waitForURL(/\/manage\/baseline\/tournaments\/[0-9a-f-]{36}$/)
  const manageUrl = new URL(page.url()).pathname
  await page.getByRole("button", { name: "Publish" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish" }).click()
  await expect(page.getByText("Tournament published")).toBeVisible()
  const publicUrl = await page.getByRole("link", { name: "Public page" }).getAttribute("href")
  return { manageUrl, slug: publicUrl!.split("/").pop()! }
}

/** Adds a player who paid at the door, from the Registrations tab. */
export async function addPlayer(page: Page, fullName: string) {
  await page.getByRole("button", { name: "Add player" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Player").fill(fullName)
  await dialog.getByRole("button", { name: new RegExp(fullName) }).click()
  await dialog.getByRole("button", { name: "Add player" }).click()
  await expect(dialog).toBeHidden()
}

/** A match's button in the admin bracket tree (desktop layout). */
export function matchButton(page: Page, label: string) {
  return page
    .locator(".hidden.md\\:block")
    .getByRole("button", { name: new RegExp(`Enter or edit the ${label} result$`) })
}

/** Enters a 2-0 best-of-three for the match with this label, the first listed side winning unless `winner` says otherwise. */
export async function enterResult(page: Page, label: string, winner: 0 | 1 = 0) {
  await matchButton(page, label).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("radio").nth(winner).click()
  const sets = winner === 0 ? ["2", "0"] : ["0", "2"]
  await dialog.getByRole("spinbutton").nth(0).fill(sets[0])
  await dialog.getByRole("spinbutton").nth(1).fill(sets[1])
  await dialog.getByRole("button", { name: "Save result" }).click()
  await expect(page.getByText(`${label} result saved`)).toBeVisible()
  await expect(dialog).toBeHidden()
}

/** The newest email Mailpit caught for an address. */
export async function latestEmail(to: string, subject: RegExp) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) =>
      r.json()
    )
    const match = (search.messages as { ID: string; Subject: string }[]).find((m) => subject.test(m.Subject))
    if (match)
      return fetch(`${MAILPIT}/api/v1/message/${match.ID}`).then(
        (r) => r.json() as Promise<{ Subject: string; Text: string }>
      )
    await new Promise((done) => setTimeout(done, 500))
  }
  throw new Error(`No email to ${to} matching ${subject}`)
}

/**
 * Serious and critical WCAG 2.1 AA problems on the page, once it has settled:
 * no requests in flight, its title in place (after a client-side navigation
 * the title arrives with the new page's metadata, a moment after the URL
 * changes), and nothing fading in (a toast mid-fade reads as low contrast).
 */
export async function seriousViolations(page: Page) {
  await page.waitForLoadState("networkidle")
  await page.waitForFunction(() => document.title.trim() !== "")
  await page.waitForFunction(() =>
    document.getAnimations().every(
      (a) =>
        a.playState !== "running" ||
        // Scroll-linked fades follow the scroll position, and spinners and skeleton pulses loop: none of them end.
        a.timeline !== document.timeline ||
        a.effect?.getComputedTiming().iterations === Infinity
    )
  )
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join(", ")})`
    )
}
