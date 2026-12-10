// Platform roles: the super admin decides who's an admin; admins can do
// everything else in the admin portal.
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { session, user } from "@/lib/db/schema"
import type { PlatformRole } from "@/lib/roles"
import { adminSetRole } from "@/server/actions/admin-users"
import { activeAdmins } from "@/server/services/notify"
import { getCurrentUser } from "@/server/session"
import { resetDatabase } from "@/test/db"
import { createPlayer, seedGame, type TestGame, type TestPlayer } from "@/test/fixtures"
import { actAs } from "@/test/session"

const roleOf = async (p: TestPlayer) =>
  (await db.select({ role: user.role }).from(user).where(eq(user.id, p.id)))[0].role

async function withRole(p: TestPlayer, role: PlatformRole) {
  await db.update(user).set({ role }).where(eq(user.id, p.id))
  return p
}

const signIn = async (p: TestPlayer) =>
  actAs({ id: p.id, name: p.fullName, email: p.email, role: (await roleOf(p)) as PlatformRole })

describe("platform roles", () => {
  let game: TestGame, boss: TestPlayer, admin: TestPlayer, player: TestPlayer
  beforeEach(async () => {
    await resetDatabase()
    game = await seedGame()
    boss = await withRole(await createPlayer(game), "superadmin")
    admin = await withRole(await createPlayer(game), "admin")
    player = await createPlayer(game)
  })

  it("gives the super admin every admin power, and knows them apart", async () => {
    await signIn(boss)
    expect(await getCurrentUser()).toMatchObject({ role: "admin", superAdmin: true })
    await signIn(admin)
    expect(await getCurrentUser()).toMatchObject({ role: "admin", superAdmin: false })
    // Both hear about Baseline's own tournaments.
    expect((await activeAdmins()).map((a) => a.id).sort()).toEqual([boss.id, admin.id].sort())
  })

  it("lets only the super admin make and remove admins, and signs them out so it applies", async () => {
    await db.insert(session).values({
      id: "player-session",
      token: "player-token",
      userId: player.id,
      expiresAt: new Date(Date.now() + 60_000),
    })

    await signIn(boss)
    expect(await adminSetRole({ userId: player.id, role: "admin" })).toEqual({ ok: true, data: { role: "admin" } })
    expect(await roleOf(player)).toBe("admin")
    expect(await db.select().from(session).where(eq(session.userId, player.id))).toEqual([])
    expect(await adminSetRole({ userId: player.id, role: "user" })).toMatchObject({ ok: true })
    expect(await roleOf(player)).toBe("user")

    for (const who of [admin, player]) {
      await signIn(who)
      expect(await adminSetRole({ userId: player.id, role: "admin" })).toEqual({
        ok: false,
        error: "Only the super admin can do that.",
      })
      expect(await adminSetRole({ userId: admin.id, role: "user" })).toMatchObject({ ok: false })
    }
    expect([await roleOf(player), await roleOf(admin)]).toEqual(["user", "admin"])
  })

  it("never changes a super admin's role from the app, their own included", async () => {
    const other = await withRole(await createPlayer(game), "superadmin")
    await signIn(boss)
    expect(await adminSetRole({ userId: boss.id, role: "user" })).toEqual({
      ok: false,
      error: "You can't change your own role.",
    })
    expect(await adminSetRole({ userId: other.id, role: "user" })).toEqual({
      ok: false,
      error: "A super admin's role can't be changed here.",
    })
    expect([await roleOf(boss), await roleOf(other)]).toEqual(["superadmin", "superadmin"])
  })
})
