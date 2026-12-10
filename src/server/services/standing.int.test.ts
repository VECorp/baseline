// How hosts are held to account: strikes and the pause two of them bring, what
// admins decide about players' reports, verifying, suspending and reinstating
// hosts, and moving a tournament from one host to another.
import { render } from "@react-email/components"
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { db, type Executor } from "@/lib/db"
import { appSettings, hostStrikes, hosts, notifications, tournamentReports, tournaments, user } from "@/lib/db/schema"
import { sendEmailSafely } from "@/lib/email/send"
import { PAUSED_BY_STRIKES } from "@/lib/hosts/strikes"
import { reinstateHost, suspendHost, verifyHost, voidStrike } from "@/server/actions/admin-hosts"
import { resolveReport } from "@/server/actions/reports"
import { featureTournament, moveTournament, unpublishTournament } from "@/server/actions/tournaments"
import { authorizeHost, authorizeTournament } from "@/server/authz"
import { NOT_FOUND } from "@/server/errors"
import { listActiveStrikes } from "@/server/queries/hosts"
import { listTournamentsForAdmin } from "@/server/queries/tournaments"
import type { SessionUser } from "@/server/session"
import { resetDatabase } from "@/test/db"
import {
  createHost,
  createPlayer,
  createReport,
  createTournamentFor,
  seedGame,
  type TestHost,
  type TestPlayer,
  type TestGame,
} from "@/test/fixtures"
import { actAs } from "@/test/session"
import { recordStrike } from "./strikes"

const MONTH_MS = 30 * 24 * 60 * 60 * 1000

let game: TestGame
let people: Record<"admin" | "owner" | "cohost" | "scorekeeper" | "reporter" | "other" | "otherOwner", TestPlayer>
let host: TestHost

const signIn = (p: TestPlayer, extra: { role?: "admin" } = {}) =>
  actAs({ id: p.id, name: p.fullName, email: p.email, ...extra })
const asAdmin = () => signIn(people.admin, { role: "admin" })
const session = (p: TestPlayer): SessionUser => ({
  id: p.id,
  name: p.fullName,
  email: p.email,
  emailVerified: true,
  role: "user",
  superAdmin: false,
  image: null,
})
const hostRow = async (id: string) => (await db.select().from(hosts).where(eq(hosts.id, id)))[0]
const titlesFor = async (userId: string) =>
  (await db.select({ title: notifications.title }).from(notifications).where(eq(notifications.userId, userId))).map(
    (n) => n.title
  )
const emailedTo = () => vi.mocked(sendEmailSafely).mock.calls.map(([message]) => message.to)
/** The last email sent to `address`, as its plain text reads. */
const emailTo = async (address: string) => {
  const message = vi
    .mocked(sendEmailSafely)
    .mock.calls.map(([m]) => m)
    .findLast((m) => m.to === address)
  if (!message) throw new Error(`No email to ${address}`)
  return { subject: message.subject, text: await render(message.react, { plainText: true }) }
}
const strikesOf = (hostId: string) => db.select().from(hostStrikes).where(eq(hostStrikes.hostId, hostId))
const pause = () => new Promise((done) => setTimeout(done, 150))

/**
 * Runs `work` in a transaction that stays open until release(), so another
 * request can arrive in the middle of it. If `work` returns a function, that
 * runs just before the commit.
 */
function held<T>(work: (tx: Executor) => Promise<T>) {
  let release!: () => void
  let started!: () => void
  const gate = new Promise<void>((done) => (release = done))
  const ready = new Promise<void>((done) => (started = done))
  const done = db.transaction(async (tx) => {
    const result = await work(tx)
    started()
    await gate
    if (typeof result === "function") await (result as () => Promise<unknown>)()
    return result
  })
  return { started: ready, release, done }
}
const tournamentFor = (
  h?: TestHost,
  extra: Parameters<typeof createTournamentFor>[1] extends infer O ? Partial<O> : never = {}
) => createTournamentFor(game, { format: "Doubles", host: h, ...extra })

beforeEach(async () => {
  await resetDatabase()
  game = await seedGame()
  const make = (name: string) => createPlayer(game, { name })
  people = {
    admin: await make("Ada Admin"),
    owner: await make("Jordan Owner"),
    cohost: await make("Andre Cohost"),
    scorekeeper: await make("Hannah Scorekeeper"),
    reporter: await make("Riley Reporter"),
    other: await make("Sam Second"),
    otherOwner: await make("Olive Otherowner"),
  }
  await db.update(user).set({ role: "admin" }).where(eq(user.id, people.admin.id))
  host = await createHost({
    name: "Rift Rivals",
    owners: [people.owner],
    cohosts: [people.cohost],
    scorekeepers: [people.scorekeeper],
    verified: true,
  })
  vi.mocked(sendEmailSafely).mockClear()
})

describe("strikes", () => {
  it("pause a host at two in 12 months, and voiding one makes it active again", async () => {
    const [first, second] = [await tournamentFor(host), await tournamentFor(host)]
    asAdmin()

    const upheld = await resolveReport({
      reportId: (await createReport(first, people.reporter)).id,
      outcome: "upheld",
      note: "The shirts never came.",
    })
    expect(upheld).toEqual({ ok: true, data: { outcome: "upheld", strike: { paused: false, activeStrikes: 1 } } })
    expect(await hostRow(host.id)).toMatchObject({ status: "active" })
    const [strike] = await strikesOf(host.id)
    expect(strike).toMatchObject({
      tournamentId: first.id,
      kind: "upheld_report",
      note: "Prize not delivered: The shirts never came.",
    })
    // The owners and co-hosts hear about it; scorekeepers only enter results.
    expect(await titlesFor(people.owner.id)).toContain("Rift Rivals got a strike")
    expect(await titlesFor(people.cohost.id)).toContain("Rift Rivals got a strike")
    expect(await titlesFor(people.scorekeeper.id)).toEqual([])
    expect(emailedTo().sort()).toEqual([people.owner.email, people.cohost.email].sort())
    const email = await emailTo(people.owner.email)
    expect(email.subject).toBe("Rift Rivals got a strike")
    expect(email.text).toContain("A player's report was upheld: Prize not delivered")
    expect(email.text).toContain("The shirts never came.")
    expect(email.text).toContain("A second one pauses it until Baseline reviews them.")
    expect(await titlesFor(people.reporter.id)).toEqual(["We reviewed your report about " + first.name])
    // Its team sees the strike in the workspace.
    const managed = await authorizeHost(session(people.scorekeeper), { hostId: host.id }, "view")
    expect(await listActiveStrikes(managed)).toMatchObject([
      { kind: "upheld_report", tournament: { id: first.id }, note: "Prize not delivered: The shirts never came." },
    ])

    const pausing = await resolveReport({
      reportId: (await createReport(second, people.reporter)).id,
      outcome: "upheld",
    })
    expect(pausing).toMatchObject({ ok: true, data: { strike: { paused: true, activeStrikes: 2 } } })
    expect(await hostRow(host.id)).toMatchObject({ status: "paused", statusReason: PAUSED_BY_STRIKES })
    expect(await titlesFor(people.owner.id)).toContain("Rift Rivals is paused")
    // Paused: it runs what it has, but can't put anything new on the calendar.
    await expect(authorizeTournament(session(people.owner), { tournamentId: second.id }, "run")).resolves.toBeTruthy()
    await expect(authorizeTournament(session(people.owner), { tournamentId: second.id }, "list")).rejects.toThrow(
      /paused/
    )

    const voided = await voidStrike({ strikeId: strike.id, note: "The host showed us the delivery receipt." })
    expect(voided).toEqual({ ok: true, data: { hostName: "Rift Rivals", activeStrikes: 1, reinstated: true } })
    expect(await hostRow(host.id)).toMatchObject({ status: "active", statusReason: null })
    expect((await strikesOf(host.id)).find((s) => s.id === strike.id)).toMatchObject({
      voidedBy: people.admin.id,
      voidNote: "The host showed us the delivery receipt.",
    })
    expect(await titlesFor(people.owner.id)).toContain("Rift Rivals is active again")
    expect((await listActiveStrikes(managed)).map((s) => s.tournament.id)).toEqual([second.id])
    expect(await voidStrike({ strikeId: strike.id, note: "Again" })).toEqual({
      ok: false,
      error: "That strike was already voided.",
    })
  })

  it("come once per tournament, never to Baseline's own host, and stop counting after 12 months", async () => {
    const [t, later] = [await tournamentFor(host), await tournamentFor(host)]
    const official = await tournamentFor()
    asAdmin()
    // Two players agree about one tournament: one strike.
    await resolveReport({ reportId: (await createReport(t, people.reporter)).id, outcome: "upheld" })
    const again = await resolveReport({ reportId: (await createReport(t, people.other)).id, outcome: "upheld" })
    expect(again).toEqual({ ok: true, data: { outcome: "upheld", strike: null } })
    expect(await strikesOf(host.id)).toHaveLength(1)
    expect(await titlesFor(people.other.id)).toEqual([`We reviewed your report about ${t.name}`])

    // Baseline runs its own tournaments: nothing to strike.
    const ours = await resolveReport({
      reportId: (await createReport(official, people.reporter)).id,
      outcome: "upheld",
    })
    expect(ours).toMatchObject({ ok: true, data: { strike: null } })
    expect(await db.select().from(hostStrikes)).toHaveLength(1)

    // The first strike was over a year ago, so a second doesn't pause the host.
    await db
      .update(hostStrikes)
      .set({ createdAt: new Date(Date.now() - 13 * MONTH_MS) })
      .where(eq(hostStrikes.hostId, host.id))
    const fresh = await resolveReport({ reportId: (await createReport(later, people.reporter)).id, outcome: "upheld" })
    expect(fresh).toMatchObject({ ok: true, data: { strike: { paused: false, activeStrikes: 1 } } })
    expect(await hostRow(host.id)).toMatchObject({ status: "active" })
  })

  it("pause the host even when two land at the same moment", async () => {
    const [a, b] = [await tournamentFor(host), await tournamentFor(host)]
    const now = new Date()
    const strike = (tournamentId: string, tx: Executor) =>
      recordStrike(tx, { hostId: host.id, tournamentId, kind: "upheld_report", reason: "A test", note: "A test" }, now)
    // The first strike's transaction is still open when the second one comes in.
    const first = held((tx) => strike(a.id, tx))
    await first.started
    const second = db.transaction((tx) => strike(b.id, tx))
    await pause()
    first.release()
    const results = await Promise.all([first.done, second])
    expect(results.map((r) => r?.paused)).toEqual([false, true])
    expect(await strikesOf(host.id)).toHaveLength(2)
    expect(await hostRow(host.id)).toMatchObject({ status: "paused" })
  })

  it("can only be voided by admins", async () => {
    const t = await tournamentFor(host)
    asAdmin()
    await resolveReport({ reportId: (await createReport(t, people.reporter)).id, outcome: "upheld" })
    const [strike] = await strikesOf(host.id)
    signIn(people.owner)
    expect(await voidStrike({ strikeId: strike.id, note: "It wasn't our fault" })).toEqual({
      ok: false,
      error: "Only admins can do that.",
    })
    expect((await strikesOf(host.id))[0].voidedAt).toBeNull()
  })
})

describe("reports", () => {
  it("dismissed tell the player, with no strike", async () => {
    const t = await tournamentFor(host)
    const report = await createReport(t, people.reporter, { reason: "other", details: "It started late." })
    asAdmin()
    expect(
      await resolveReport({ reportId: report.id, outcome: "dismissed", note: "Late, but it ran in full." })
    ).toEqual({ ok: true, data: { outcome: "dismissed", strike: null } })
    const [row] = await db.select().from(tournamentReports).where(eq(tournamentReports.id, report.id))
    expect(row).toMatchObject({
      status: "dismissed",
      resolvedBy: people.admin.id,
      resolutionNote: "Late, but it ran in full.",
    })
    expect(row.resolvedAt).toBeInstanceOf(Date)
    expect(await strikesOf(host.id)).toEqual([])
    const [notice] = await db.select().from(notifications).where(eq(notifications.userId, people.reporter.id))
    expect(notice).toMatchObject({ kind: "report", body: expect.stringContaining("didn't find a problem") })
    expect(await titlesFor(people.owner.id)).toEqual([])
  })

  it("are answered once, even when two admins answer at the same moment", async () => {
    const t = await tournamentFor(host)
    const report = await createReport(t, people.reporter)
    // Another admin's answer is being saved when this one comes in.
    const other = held(async (tx) => {
      await tx.select().from(tournamentReports).where(eq(tournamentReports.id, report.id)).for("update")
      return async () => {
        await tx
          .update(tournamentReports)
          .set({ status: "dismissed", resolvedAt: new Date() })
          .where(eq(tournamentReports.id, report.id))
      }
    })
    await other.started
    asAdmin()
    const answer = resolveReport({ reportId: report.id, outcome: "upheld" })
    await pause()
    other.release()
    await other.done
    expect(await answer).toEqual({ ok: false, error: "Someone already resolved this report." })
    expect(await strikesOf(host.id)).toEqual([])
  })

  it("are for admins to answer", async () => {
    const report = await createReport(await tournamentFor(host), people.reporter)
    signIn(people.owner)
    expect(await resolveReport({ reportId: report.id, outcome: "dismissed" })).toEqual({
      ok: false,
      error: "Only admins can do that.",
    })
    const [row] = await db.select().from(tournamentReports).where(eq(tournamentReports.id, report.id))
    expect(row.status).toBe("open")
  })
})

describe("a host's standing", () => {
  it("is verified by admins, who can take it back, and its owners hear either way", async () => {
    const unverified = await createHost({ name: "Northside Smash", owners: [people.otherOwner] })
    asAdmin()
    expect(await verifyHost({ hostId: unverified.id, verified: true })).toEqual({
      ok: true,
      data: { name: "Northside Smash", changed: true },
    })
    expect(await hostRow(unverified.id)).toMatchObject({ verified: true })
    expect(await verifyHost({ hostId: unverified.id, verified: true })).toMatchObject({ data: { changed: false } })
    expect(await verifyHost({ hostId: unverified.id, verified: false })).toMatchObject({ data: { changed: true } })
    expect(await titlesFor(people.otherOwner.id)).toEqual([
      "Northside Smash is verified",
      "Northside Smash is no longer verified",
    ])
    signIn(people.otherOwner)
    expect(await verifyHost({ hostId: unverified.id, verified: true })).toEqual({
      ok: false,
      error: "Only admins can do that.",
    })
  })

  it("can be suspended, shutting the team out with the reason, until it's reinstated", async () => {
    asAdmin()
    expect(await suspendHost({ hostId: host.id, reason: "" })).toMatchObject({
      ok: false,
      fieldErrors: { reason: [expect.any(String)] },
    })
    expect(await suspendHost({ hostId: host.id, reason: "Prizes were never paid." })).toEqual({
      ok: true,
      data: { name: "Rift Rivals" },
    })
    expect(await hostRow(host.id)).toMatchObject({ status: "suspended", statusReason: "Prizes were never paid." })
    // Everyone on the team loses the workspace, so everyone hears why.
    expect(emailedTo().sort()).toEqual([people.owner.email, people.cohost.email, people.scorekeeper.email].sort())
    expect((await emailTo(people.scorekeeper.email)).text).toContain("Prizes were never paid.")
    await expect(authorizeHost(session(people.owner), { hostId: host.id }, "view")).rejects.toThrow(/suspended/)
    expect(await suspendHost({ hostId: host.id, reason: "Again" })).toEqual({
      ok: false,
      error: "Rift Rivals is already suspended.",
    })

    expect(await reinstateHost({ hostId: host.id })).toEqual({
      ok: true,
      data: { name: "Rift Rivals", was: "suspended" },
    })
    expect(await hostRow(host.id)).toMatchObject({ status: "active", statusReason: null })
    expect(await titlesFor(people.scorekeeper.id)).toEqual(["Rift Rivals is suspended", "Rift Rivals is active again"])
    await expect(authorizeHost(session(people.owner), { hostId: host.id }, "view")).resolves.toBeTruthy()
    expect(await reinstateHost({ hostId: host.id })).toEqual({ ok: false, error: "Rift Rivals is already active." })
  })

  it("is out of reach for Baseline's own host", async () => {
    const [official] = await db.select().from(hosts).where(eq(hosts.official, true))
    asAdmin()
    const untouchable = { ok: false, error: "Baseline's own host is always verified and active." }
    expect(await verifyHost({ hostId: official.id, verified: false })).toEqual(untouchable)
    expect(await suspendHost({ hostId: official.id, reason: "Testing" })).toEqual(untouchable)
    expect(await reinstateHost({ hostId: official.id })).toEqual(untouchable)
    expect(await hostRow(official.id)).toMatchObject({ verified: true, status: "active" })
  })
})

describe("moving a tournament", () => {
  it("hands it to the new host's team, and its old team loses it", async () => {
    const other = await createHost({ name: "Northside Smash", owners: [people.otherOwner], verified: true })
    const t = await tournamentFor(host)
    asAdmin()
    expect(await moveTournament({ tournamentId: t.id, hostId: other.id })).toEqual({
      ok: true,
      data: { name: t.name, host: { handle: other.handle, name: "Northside Smash" } },
    })
    const [moved] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    expect(moved.hostId).toBe(other.id)
    await expect(authorizeTournament(session(people.otherOwner), { tournamentId: t.id }, "run")).resolves.toMatchObject(
      {
        hostId: other.id,
        access: "owner",
      }
    )
    await expect(authorizeTournament(session(people.cohost), { tournamentId: t.id }, "run")).rejects.toThrow(NOT_FOUND)
    expect(await titlesFor(people.otherOwner.id)).toEqual([`Northside Smash runs ${t.name} now`])
    expect(emailedTo()).toEqual([people.otherOwner.email])
    expect(await titlesFor(people.owner.id)).toEqual([`${t.name} moved to Northside Smash`])
  })

  it("to Baseline turns check-in off, since Baseline never checks in", async () => {
    const t = await tournamentFor(host, { checkInRequired: true })
    const [official] = await db.select().from(hosts).where(eq(hosts.official, true))
    asAdmin()
    expect(await moveTournament({ tournamentId: t.id, hostId: official.id })).toMatchObject({ ok: true })
    const [moved] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    expect(moved).toMatchObject({ hostId: official.id, checkInRequired: false })
    // Admins run it, so there's no team to email.
    expect(emailedTo()).toEqual([])
  })

  it("refuses finished tournaments, its own host, hosts in bad standing and entry fees going to a community host", async () => {
    const paused = await createHost({ name: "Paused Club", owners: [people.otherOwner], status: "paused" })
    const suspended = await createHost({ name: "Suspended Club", status: "suspended" })
    const t = await tournamentFor(host)
    const paid = await tournamentFor(undefined, { fee: 10 })
    asAdmin()
    expect(await moveTournament({ tournamentId: t.id, hostId: host.id })).toMatchObject({
      ok: false,
      error: `Rift Rivals already runs ${t.name}.`,
    })
    expect(await moveTournament({ tournamentId: t.id, hostId: paused.id })).toMatchObject({
      ok: false,
      error: "Paused Club is paused, so it can't take on tournaments.",
    })
    expect(await moveTournament({ tournamentId: t.id, hostId: suspended.id })).toMatchObject({
      ok: false,
      error: "Suspended Club is suspended, so it can't take on tournaments.",
    })
    expect(await moveTournament({ tournamentId: paid.id, hostId: host.id })).toMatchObject({
      ok: false,
      error: expect.stringContaining("entry fee stay with Baseline"),
    })
    await db.update(tournaments).set({ status: "completed" }).where(eq(tournaments.id, t.id))
    const other = await createHost({ name: "Northside Smash", verified: true })
    expect(await moveTournament({ tournamentId: t.id, hostId: other.id })).toEqual({
      ok: false,
      error: `${t.name} is over, so it stays with the host that ran it.`,
    })
    const [unmoved] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    expect(unmoved.hostId).toBe(host.id)
  })
})

describe("featuring a tournament", () => {
  it("puts a published one on the home page until an admin takes it off or it's unpublished", async () => {
    const t = await tournamentFor(host)
    const featuredAt = async () => (await db.select().from(tournaments).where(eq(tournaments.id, t.id)))[0].featuredAt
    signIn(people.owner)
    expect(await featureTournament({ tournamentId: t.id, featured: true })).toMatchObject({ ok: false })
    expect(await featuredAt()).toBeNull()

    asAdmin()
    expect(await featureTournament({ tournamentId: t.id, featured: true })).toEqual({
      ok: true,
      data: { featured: true },
    })
    expect(await featuredAt()).toBeInstanceOf(Date)
    expect((await listTournamentsForAdmin("featured")).map((r) => r.id)).toEqual([t.id])
    expect(await featureTournament({ tournamentId: t.id, featured: false })).toMatchObject({ ok: true })
    expect(await featuredAt()).toBeNull()
    expect(await listTournamentsForAdmin("featured")).toEqual([])

    // Back to draft, it's off the home page, and a draft can't be put there.
    await featureTournament({ tournamentId: t.id, featured: true })
    expect(await unpublishTournament({ tournamentId: t.id })).toMatchObject({ ok: true })
    expect(await featuredAt()).toBeNull()
    expect(await featureTournament({ tournamentId: t.id, featured: true })).toEqual({
      ok: false,
      error: "Publish it first: only tournaments on the site can be featured.",
    })
  })
})

describe("who can host", () => {
  it("lets unverified hosts list tournaments only while hosting is open", async () => {
    const unverified = await createHost({ name: "Fresh Club", owners: [people.otherOwner] })
    const t = await tournamentFor(unverified)
    const list = () => authorizeTournament(session(people.otherOwner), { tournamentId: t.id }, "list")
    await expect(list()).rejects.toThrow(/verified hosts/)
    asAdmin()
    const { updateHostingSettings } = await import("@/server/actions/settings")
    expect(await updateHostingSettings({ open: true })).toEqual({ ok: true, data: { open: true } })
    expect((await db.select().from(appSettings))[0].hostingOpen).toBe(true)
    await expect(list()).resolves.toMatchObject({ access: "owner" })
    signIn(people.otherOwner)
    expect(await updateHostingSettings({ open: false })).toEqual({ ok: false, error: "Only admins can do that." })
  })
})
