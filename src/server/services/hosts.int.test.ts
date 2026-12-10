// Host pages and their teams: who can start one, the handles they keep,
// inviting people onto the team, roles, and never losing the last owner.
import { and, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { db } from "@/lib/db"
import { appSettings, hostMembers, hosts, notifications, user } from "@/lib/db/schema"
import { sendEmailSafely } from "@/lib/email/send"
import {
  answerHostInvite,
  changeTeamMemberRole,
  checkHostHandle,
  createHost,
  inviteToTeam,
  leaveTeam,
  removeFromTeam,
  updateHostPage,
} from "@/server/actions/hosts"
import { authorizeHost } from "@/server/authz"
import { listHostTeam } from "@/server/queries/hosts"
import type { SessionUser } from "@/server/session"
import { resetDatabase } from "@/test/db"
import { createHost as makeHost, createPlayer, seedGame, type TestPlayer, type TestGame } from "@/test/fixtures"
import { actAs } from "@/test/session"
import { MAX_OWNED_HOSTS, MAX_PENDING_TEAM_INVITES } from "./hosts"

const signIn = (p: TestPlayer, extra: { role?: "admin"; emailVerified?: boolean } = {}) =>
  actAs({ id: p.id, name: p.fullName, email: p.email, ...extra })
const session = (p: TestPlayer): SessionUser => ({
  id: p.id,
  name: p.fullName,
  email: p.email,
  emailVerified: true,
  role: "user",
  superAdmin: false,
  image: null,
})

const membership = async (hostId: string, userId: string) => {
  const [row] = await db
    .select()
    .from(hostMembers)
    .where(and(eq(hostMembers.hostId, hostId), eq(hostMembers.userId, userId)))
  return row ?? null
}
const noticesFor = (userId: string) => db.select().from(notifications).where(eq(notifications.userId, userId))
const openHosting = () => db.update(appSettings).set({ hostingOpen: true })

let game: TestGame
beforeEach(async () => {
  await resetDatabase()
  game = await seedGame()
  vi.mocked(sendEmailSafely).mockClear()
})

describe("creating a host page", () => {
  it("is for admins while hosting is closed, and anyone with a confirmed email once it's open", async () => {
    const player = await createPlayer(game, { name: "Jordan Reyes" })
    const admin = await createPlayer(game, { name: "Ada Admin" })
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    const page = { name: "Court Rivals", handle: "court-rivals", bio: "Doubles nights every Friday." }

    signIn(player)
    expect(await createHost(page)).toEqual({
      ok: false,
      error: "Hosting is invite-only for now. Baseline sets up new hosts.",
    })

    signIn(admin, { role: "admin" })
    expect(await createHost(page)).toEqual({ ok: true, data: { handle: "court-rivals" } })
    const [byAdmin] = await db.select().from(hosts).where(eq(hosts.handle, "court-rivals"))
    // Admins vouch for the hosts they set up, so they can host while hosting is closed.
    expect(byAdmin).toMatchObject({ name: "Court Rivals", verified: true, official: false, createdBy: admin.id })
    expect(await membership(byAdmin.id, admin.id)).toMatchObject({ role: "owner", acceptedAt: expect.any(Date) })

    await openHosting()
    signIn(player, { emailVerified: false })
    expect(await createHost({ ...page, handle: "jordans-runs" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("confirm your email"),
    })
    signIn(player)
    expect(await createHost({ ...page, handle: "jordans-runs" })).toMatchObject({ ok: true })
    const [byPlayer] = await db.select().from(hosts).where(eq(hosts.handle, "jordans-runs"))
    expect(byPlayer.verified).toBe(false)
    expect(await membership(byPlayer.id, player.id)).toMatchObject({ role: "owner" })
  })

  it("keeps handles unique whatever their case, and off words the site uses", async () => {
    await openHosting()
    const player = await createPlayer(game)
    signIn(player)
    expect((await createHost({ name: "Court Rivals", handle: "court-rivals" })).ok).toBe(true)

    const taken = await createHost({ name: "Court Rivals Too", handle: "Court-RIVALS" })
    expect(taken).toMatchObject({ ok: false, fieldErrors: { handle: ["That handle is taken"] } })
    expect(await createHost({ name: "New", handle: "new" })).toMatchObject({
      ok: false,
      fieldErrors: { handle: ["That handle is reserved"] },
    })
    expect(await createHost({ name: "Bad", handle: "two--hyphens" })).toMatchObject({ ok: false })

    expect(await checkHostHandle({ handle: "Court-Rivals" })).toEqual({
      ok: true,
      data: { available: false, reason: "That handle is taken" },
    })
    expect(await checkHostHandle({ handle: "baron-pit" })).toEqual({
      ok: true,
      data: { available: true, reason: null },
    })
  })

  it(`caps a player at ${MAX_OWNED_HOSTS} host pages, even when they're created at once`, async () => {
    await openHosting()
    const player = await createPlayer(game)
    signIn(player)
    for (let i = 1; i < MAX_OWNED_HOSTS; i++) {
      expect((await createHost({ name: `Club ${i}`, handle: `club-${i}` })).ok).toBe(true)
    }
    const both = await Promise.all([
      createHost({ name: "Club A", handle: "club-a" }),
      createHost({ name: "Club B", handle: "club-b" }),
    ])
    expect(both.filter((r) => r.ok)).toHaveLength(1)
    expect(both.find((r) => !r.ok)).toMatchObject({
      error: `You already own ${MAX_OWNED_HOSTS} host pages, the most one person can.`,
    })
  })
})

describe("a host's team", () => {
  let owner: TestPlayer
  let cohost: TestPlayer
  let host: Awaited<ReturnType<typeof makeHost>>
  beforeEach(async () => {
    owner = await createPlayer(game, { name: "Olive Owner" })
    cohost = await createPlayer(game, { name: "Cole Cohost" })
    host = await makeHost({ name: "Court Rivals", owners: [owner], cohosts: [cohost], verified: true })
  })

  it("invites a player by handle, who joins once they accept", async () => {
    const player = await createPlayer(game, { name: "Priya Nguyen" })
    signIn(owner)
    expect(await inviteToTeam({ hostId: host.id, handle: `@${player.handle}`, role: "scorekeeper" })).toEqual({
      ok: true,
      data: { name: "Priya Nguyen" },
    })
    expect(await membership(host.id, player.id)).toMatchObject({ role: "scorekeeper", acceptedAt: null })
    // Not on the team until they accept.
    await expect(authorizeHost(session(player), { hostId: host.id }, "view")).rejects.toThrow()
    expect(await noticesFor(player.id)).toEqual([
      expect.objectContaining({ kind: "host", title: "Join Court Rivals", href: "/manage" }),
    ])
    expect(vi.mocked(sendEmailSafely)).toHaveBeenCalledWith(
      expect.objectContaining({ to: player.email, subject: "Olive Owner invited you to join Court Rivals" })
    )

    signIn(player)
    expect(await answerHostInvite({ hostId: host.id, accept: true })).toEqual({
      ok: true,
      data: { handle: host.handle, name: "Court Rivals" },
    })
    expect(await membership(host.id, player.id)).toMatchObject({ acceptedAt: expect.any(Date) })
    await expect(authorizeHost(session(player), { hostId: host.id }, "view")).resolves.toMatchObject({
      access: "scorekeeper",
    })
    // Whoever invited them hears about it.
    expect(await noticesFor(owner.id)).toEqual([
      expect.objectContaining({ title: "Priya Nguyen joined Court Rivals", href: `/manage/${host.handle}/members` }),
    ])
    expect(await answerHostInvite({ hostId: host.id, accept: true })).toMatchObject({
      ok: false,
      error: "You're already on the Court Rivals team.",
    })
  })

  it("lets the invited player decline, and owners cancel an invite", async () => {
    const [declines, canceled] = [await createPlayer(game), await createPlayer(game)]
    signIn(owner)
    for (const p of [declines, canceled]) {
      expect((await inviteToTeam({ hostId: host.id, handle: p.handle, role: "cohost" })).ok).toBe(true)
    }
    signIn(declines)
    expect((await answerHostInvite({ hostId: host.id, accept: false })).ok).toBe(true)
    expect(await membership(host.id, declines.id)).toBeNull()

    signIn(owner)
    expect((await removeFromTeam({ hostId: host.id, userId: canceled.id })).ok).toBe(true)
    signIn(canceled)
    expect(await answerHostInvite({ hostId: host.id, accept: true })).toEqual({
      ok: false,
      error: "That invite was canceled.",
    })
  })

  it("won't invite someone twice, someone already on the team, or a handle nobody has", async () => {
    const player = await createPlayer(game, { name: "Kenji Kim" })
    signIn(owner)
    expect((await inviteToTeam({ hostId: host.id, handle: player.handle, role: "cohost" })).ok).toBe(true)
    expect(await inviteToTeam({ hostId: host.id, handle: player.handle, role: "owner" })).toEqual({
      ok: false,
      error: "Kenji Kim is already invited.",
    })
    expect(await inviteToTeam({ hostId: host.id, handle: cohost.handle, role: "cohost" })).toEqual({
      ok: false,
      error: "Cole Cohost is already on the team.",
    })
    expect(await inviteToTeam({ hostId: host.id, handle: "nobody-here", role: "cohost" })).toEqual({
      ok: false,
      error: "We couldn't find a player with that handle.",
    })
    // Only owners invite.
    signIn(cohost)
    expect(await inviteToTeam({ hostId: host.id, handle: (await createPlayer(game)).handle, role: "cohost" })).toEqual({
      ok: false,
      error: "Only the host's owners can do that.",
    })
  })

  it(`keeps at most ${MAX_PENDING_TEAM_INVITES} invites waiting`, async () => {
    signIn(owner)
    for (let i = 0; i < MAX_PENDING_TEAM_INVITES; i++) {
      const p = await createPlayer(game)
      expect((await inviteToTeam({ hostId: host.id, handle: p.handle, role: "scorekeeper" })).ok).toBe(true)
    }
    const one = await createPlayer(game)
    expect(await inviteToTeam({ hostId: host.id, handle: one.handle, role: "scorekeeper" })).toMatchObject({
      ok: false,
      error: expect.stringContaining(`${MAX_PENDING_TEAM_INVITES} invites waiting`),
    })
  })

  it("always keeps an owner", async () => {
    signIn(owner)
    const needsOwner = "Every host needs an owner. Make someone else an owner first."
    expect(await changeTeamMemberRole({ hostId: host.id, userId: owner.id, role: "cohost" })).toEqual({
      ok: false,
      error: needsOwner,
    })
    expect(await leaveTeam({ hostId: host.id })).toEqual({
      ok: false,
      error: "You're the only owner. Make someone else an owner before you leave.",
    })
    const admin = await createPlayer(game)
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    signIn(admin, { role: "admin" })
    expect(await removeFromTeam({ hostId: host.id, userId: owner.id })).toEqual({ ok: false, error: needsOwner })

    // Two owners demoting each other at once: one goes through, and an owner is left.
    signIn(owner)
    expect((await changeTeamMemberRole({ hostId: host.id, userId: cohost.id, role: "owner" })).ok).toBe(true)
    signIn(admin, { role: "admin" })
    const results = await Promise.all([
      changeTeamMemberRole({ hostId: host.id, userId: owner.id, role: "cohost" }),
      changeTeamMemberRole({ hostId: host.id, userId: cohost.id, role: "cohost" }),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    const team = await listHostTeam(await authorizeHost(session(owner), { hostId: host.id }, "view"))
    expect(team.filter((m) => m.role === "owner")).toHaveLength(1)
  })

  it("lets members leave, and owners take people off the team", async () => {
    const keeper = await createPlayer(game)
    await db
      .insert(hostMembers)
      .values({ hostId: host.id, userId: keeper.id, role: "scorekeeper", acceptedAt: new Date() })

    signIn(cohost)
    expect(await leaveTeam({ hostId: host.id })).toEqual({ ok: true, data: { name: "Court Rivals" } })
    expect(await membership(host.id, cohost.id)).toBeNull()
    expect(await updateHostPage({ hostId: host.id, page: { name: "Cole's Club", bio: null } })).toMatchObject({
      ok: false,
    })

    signIn(owner)
    expect((await removeFromTeam({ hostId: host.id, userId: keeper.id })).ok).toBe(true)
    expect(await noticesFor(keeper.id)).toEqual([
      expect.objectContaining({ title: "You're no longer on the Court Rivals team" }),
    ])
    expect((await updateHostPage({ hostId: host.id, page: { name: "Court Rivals Club", bio: "Runs." } })).ok).toBe(true)
    const [row] = await db.select().from(hosts).where(eq(hosts.id, host.id))
    expect(row).toMatchObject({ name: "Court Rivals Club", bio: "Runs.", handle: host.handle })
  })

  it("has no team for Baseline's own host", async () => {
    const admin = await createPlayer(game)
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    const [official] = await db.select().from(hosts).where(eq(hosts.official, true))
    signIn(admin, { role: "admin" })
    expect(await inviteToTeam({ hostId: official.id, handle: cohost.handle, role: "cohost" })).toEqual({
      ok: false,
      error: "Baseline's own tournaments are run by its admins, so it has no team to join.",
    })
  })
})
