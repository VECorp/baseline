// Bans: only the super admin bans, never themselves or another super admin. A banned account is
// signed out and drops off the public site until the ban ends or is lifted.
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { account, banAppeals, bans, notifications, session, user } from "@/lib/db/schema"
import type { PlatformRole } from "@/lib/roles"
import { banUser, decideBanAppeal, unbanUser } from "@/server/actions/admin-users"
import { appealBan } from "@/server/actions/ban-appeals"
import { listUsersForAdmin } from "@/server/queries/admin-users"
import { listDirectoryPlayers } from "@/server/queries/directory"
import { getPublicPlayer, searchPublicPlayers } from "@/server/queries/players"
import { resetDatabase } from "@/test/db"
import { createPlayer, seedGame, type TestGame, type TestPlayer } from "@/test/fixtures"
import { actAs } from "@/test/session"

const accountOf = async (p: TestPlayer) => (await db.select().from(user).where(eq(user.id, p.id)))[0]

async function withRole(p: TestPlayer, role: PlatformRole) {
  await db.update(user).set({ role }).where(eq(user.id, p.id))
  return p
}

const signIn = async (p: TestPlayer) =>
  actAs({ id: p.id, name: p.fullName, email: p.email, role: (await accountOf(p)).role as PlatformRole })

/** Whether anyone browsing the site can find them. */
async function isPublic(p: TestPlayer) {
  const [profile, search, directory] = await Promise.all([
    getPublicPlayer(p.handle),
    searchPublicPlayers(p.fullName),
    listDirectoryPlayers({ q: p.fullName, sort: "wins", page: 1, pageSize: 10 }),
  ])
  const found = [profile !== null, search.length > 0, directory.players.length > 0]
  expect(new Set(found).size, `profile, search and directory agree: ${found}`).toBe(1)
  return found[0]
}

describe("bans", () => {
  let game: TestGame, boss: TestPlayer, admin: TestPlayer, cheater: TestPlayer
  beforeEach(async () => {
    await resetDatabase()
    game = await seedGame()
    boss = await withRole(await createPlayer(game, { name: "Boss Person" }), "superadmin")
    admin = await withRole(await createPlayer(game, { name: "Admin Person" }), "admin")
    cheater = await createPlayer(game, { name: "Smurf Account" })
  })

  it("let the super admin ban a player for a while: signed out, off the site, back when it's lifted", async () => {
    await db
      .insert(session)
      .values({ id: "s1", token: "t1", userId: cheater.id, expiresAt: new Date(Date.now() + 60_000) })
    expect(await isPublic(cheater)).toBe(true)

    await signIn(boss)
    const before = Date.now()
    expect(await banUser({ userId: cheater.id, reason: "Played on a friend's account", length: "7d" })).toMatchObject({
      ok: true,
    })
    const banned = await accountOf(cheater)
    expect(banned).toMatchObject({ banned: true, banReason: "Played on a friend's account" })
    expect(banned.banExpires!.getTime() - before).toBeGreaterThanOrEqual(7 * 86_400_000 - 1000)
    expect(await db.select().from(session).where(eq(session.userId, cheater.id))).toEqual([])
    expect(await isPublic(cheater)).toBe(false)

    expect(await unbanUser({ userId: cheater.id })).toMatchObject({ ok: true })
    expect(await accountOf(cheater)).toMatchObject({ banned: false, banReason: null, banExpires: null })
    expect(await isPublic(cheater)).toBe(true)
  })

  it("lets a ban that ran out lapse, and a permanent one stand", async () => {
    await db
      .update(user)
      .set({ banned: true, banReason: "Old", banExpires: new Date(Date.now() - 1000) })
      .where(eq(user.id, cheater.id))
    expect(await isPublic(cheater)).toBe(true)

    await signIn(boss)
    await banUser({ userId: cheater.id, reason: "For good", length: "permanent" })
    expect(await accountOf(cheater)).toMatchObject({ banned: true, banExpires: null })
    expect(await isPublic(cheater)).toBe(false)
  })

  it("is the super admin's alone, and never reaches themselves or another super admin", async () => {
    for (const who of [admin, cheater]) {
      await signIn(who)
      const target = who.id === cheater.id ? admin : cheater
      expect(await banUser({ userId: target.id, reason: "No", length: "1d" })).toEqual({
        ok: false,
        error: "Only the super admin can do that.",
      })
      expect(await unbanUser({ userId: cheater.id })).toMatchObject({ ok: false })
    }

    const other = await withRole(await createPlayer(game, { name: "Other Boss" }), "superadmin")
    await signIn(boss)
    expect(await banUser({ userId: boss.id, reason: "Oops", length: "1d" })).toEqual({
      ok: false,
      error: "You can't ban yourself.",
    })
    expect(await banUser({ userId: other.id, reason: "Rivalry", length: "1d" })).toEqual({
      ok: false,
      error: "A super admin can't be banned.",
    })
    expect(await banUser({ userId: cheater.id, reason: "", length: "1d" })).toMatchObject({ ok: false })
    expect((await accountOf(cheater)).banned).toBeFalsy()

    // An admin can be banned (by the super admin).
    expect(await banUser({ userId: admin.id, reason: "Abused the admin portal", length: "30d" })).toMatchObject({
      ok: true,
    })
  })

  it("keeps every ban: who banned, who lifted it, and a new ban replacing one in force", async () => {
    await signIn(boss)
    await banUser({ userId: cheater.id, reason: "First", length: "1d" })
    await banUser({ userId: cheater.id, reason: "Second", length: "permanent" })
    await unbanUser({ userId: cheater.id })
    const history = await db.select().from(bans).where(eq(bans.userId, cheater.id)).orderBy(bans.createdAt)
    expect(history.map((b) => [b.reason, b.bannedBy, b.liftedBy])).toEqual([
      ["First", boss.id, boss.id],
      ["Second", boss.id, boss.id],
    ])
    expect(history.every((b) => b.liftedAt)).toBe(true)
  })

  describe("appeals", () => {
    const PASSWORD = "smurf-password-1"
    const appeal = (message = "It was my brother on my account, it won't happen again.", password = PASSWORD) =>
      appealBan({ email: cheater.email.toUpperCase(), password, message })

    beforeEach(async () => {
      await db.insert(account).values({
        id: `${cheater.id}_cred`,
        accountId: cheater.id,
        providerId: "credential",
        userId: cheater.id,
        password: await hashPassword(PASSWORD),
      })
      actAs(null)
    })

    it("take the account's password, one per ban, and tell the super admin", async () => {
      expect(await appeal()).toMatchObject({ ok: false, error: "This account isn't banned. Sign in as usual." })
      await signIn(boss)
      await banUser({ userId: cheater.id, reason: "Smurfing", length: "30d" })
      actAs(null)

      expect(await appeal(undefined, "wrong-password")).toMatchObject({
        ok: false,
        error: "That email and password don't match a banned account.",
      })
      expect(await appeal("Too short")).toMatchObject({ ok: false, fieldErrors: { message: [expect.any(String)] } })
      expect(await appeal()).toMatchObject({ ok: true })
      expect(await appeal()).toMatchObject({ ok: false, error: expect.stringMatching(/already appealed/) })

      const told = await db.select().from(notifications).where(eq(notifications.userId, boss.id))
      expect(told).toMatchObject([{ title: "Smurf Account appealed their ban", href: `/admin/users/${cheater.id}` }])
      await signIn(admin)
      expect((await listUsersForAdmin({ q: "", filter: "appeals", page: 1 })).rows.map((r) => r.id)).toEqual([
        cheater.id,
      ])
    })

    it("can't be used to guess a password", async () => {
      await signIn(boss)
      await banUser({ userId: cheater.id, reason: "Smurfing", length: "30d" })
      actAs(null)
      for (let i = 0; i < 5; i++) await appeal(undefined, `guess-${i}`)
      expect(await appeal()).toMatchObject({ ok: false, error: expect.stringMatching(/Too many tries/) })
    })

    it("are decided by the super admin: accepting lifts the ban, turning one down keeps it", async () => {
      await signIn(boss)
      await banUser({ userId: cheater.id, reason: "Smurfing", length: "permanent" })
      actAs(null)
      await appeal()
      const [pending] = await db.select().from(banAppeals)

      await signIn(admin)
      expect(await decideBanAppeal({ appealId: pending.id, accept: true, reply: "" })).toMatchObject({
        ok: false,
        error: "Only the super admin can do that.",
      })

      await signIn(boss)
      expect(await decideBanAppeal({ appealId: pending.id, accept: false, reply: "Not convinced." })).toMatchObject({
        ok: true,
      })
      expect(await accountOf(cheater)).toMatchObject({ banned: true })
      expect(await decideBanAppeal({ appealId: pending.id, accept: true, reply: "" })).toMatchObject({
        ok: false,
        error: "That appeal was already decided.",
      })

      // A new ban can be appealed again, and accepting it lifts it.
      await banUser({ userId: cheater.id, reason: "Smurfing again", length: "7d" })
      actAs(null)
      expect(await appeal()).toMatchObject({ ok: true })
      const [second] = await db.select().from(banAppeals).where(eq(banAppeals.status, "pending"))
      await signIn(boss)
      expect(await decideBanAppeal({ appealId: second.id, accept: true, reply: "Fair enough." })).toMatchObject({
        ok: true,
      })
      expect(await accountOf(cheater)).toMatchObject({ banned: false })
      const [lifted] = await db.select().from(bans).where(eq(bans.reason, "Smurfing again"))
      expect(lifted.liftedBy).toBe(boss.id)
      expect(
        await db
          .select({ title: notifications.title })
          .from(notifications)
          .where(eq(notifications.userId, cheater.id))
          .orderBy(notifications.createdAt)
      ).toEqual([{ title: "Your Baseline ban appeal was turned down" }, { title: "Your Baseline ban was lifted" }])
    })
  })
})
