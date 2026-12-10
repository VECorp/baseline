// Hosts inviting players to sign up for a tournament: one invite per player
// per tournament, a daily cap per host, and the player registers themselves.
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { db } from "@/lib/db"
import { hostInvites, notifications, tournaments } from "@/lib/db/schema"
import { sendEmailSafely } from "@/lib/email/send"
import { DAILY_INVITE_CAP } from "@/lib/hosts/input"
import { invitePlayer } from "@/server/actions/roster"
import { countInvitesToday, listTournamentInvites } from "@/server/queries/hosts"
import { managedBy } from "@/test/authz"
import { resetDatabase } from "@/test/db"
import {
  createHost,
  createPlayer,
  createTournamentFor,
  registerFree,
  seedGame,
  type TestPlayer,
  type TestGame,
  type TestTournament,
} from "@/test/fixtures"
import { actAs } from "@/test/session"

const signIn = (p: TestPlayer) => actAs({ id: p.id, name: p.fullName, email: p.email })
const asUser = (p: TestPlayer) => ({
  id: p.id,
  name: p.fullName,
  email: p.email,
  emailVerified: true,
  role: "user" as const,
  superAdmin: false,
  image: null,
})

let game: TestGame
let cohost: TestPlayer
let t: TestTournament
beforeEach(async () => {
  await resetDatabase()
  game = await seedGame()
  cohost = await createPlayer(game, { name: "Cole Cohost" })
  const host = await createHost({
    name: "Rift Runners",
    owners: [await createPlayer(game)],
    cohosts: [cohost],
    verified: true,
  })
  t = await createTournamentFor(game, { format: "Singles", mode: "Hard", host, maxEntries: 8 })
  vi.mocked(sendEmailSafely).mockClear()
})

describe("inviting players", () => {
  it("emails the player a link to sign up and tells them in the app, once per tournament", async () => {
    const player = await createPlayer(game, { name: "Kenji Kim" })
    signIn(cohost)
    expect(await invitePlayer({ tournamentId: t.id, handle: player.handle })).toEqual({
      ok: true,
      data: { name: "Kenji Kim" },
    })
    const path = `/tournaments/${t.slug}/register`
    expect(await db.select().from(notifications).where(eq(notifications.userId, player.id))).toEqual([
      expect.objectContaining({ kind: "invite", title: `You're invited: ${t.name}`, href: path }),
    ])
    expect(vi.mocked(sendEmailSafely)).toHaveBeenCalledWith(
      expect.objectContaining({ to: player.email, subject: `Rift Runners invited you to ${t.name}` })
    )
    expect(await invitePlayer({ tournamentId: t.id, handle: player.handle })).toEqual({
      ok: false,
      error: "Kenji Kim is already invited.",
    })

    // The host sees who's invited, and who signed up.
    await registerFree(t, player)
    const managed = await managedBy(asUser(cohost), t.id)
    expect(await listTournamentInvites(managed)).toEqual([
      expect.objectContaining({ name: "Kenji Kim", handle: player.handle, sentBy: "Cole Cohost", registered: true }),
    ])
    expect(await countInvitesToday(managed)).toBe(1)
  })

  it("won't invite players already in, or to a tournament that isn't taking sign-ups", async () => {
    const player = await createPlayer(game, { name: "Maya Chen" })
    await registerFree(t, player)
    signIn(cohost)
    expect(await invitePlayer({ tournamentId: t.id, handle: player.handle })).toEqual({
      ok: false,
      error: "Maya Chen is already registered.",
    })
    const other = await createPlayer(game)
    await db.update(tournaments).set({ status: "draft" }).where(eq(tournaments.id, t.id))
    expect(await invitePlayer({ tournamentId: t.id, handle: other.handle })).toEqual({
      ok: false,
      error: "Publish the tournament first, so invited players can sign up.",
    })
    await db
      .update(tournaments)
      .set({ status: "published", registrationDeadline: new Date(Date.now() - 60_000) })
      .where(eq(tournaments.id, t.id))
    expect(await invitePlayer({ tournamentId: t.id, handle: other.handle })).toEqual({
      ok: false,
      error: "Registration has closed.",
    })
  })

  it(`stops at ${DAILY_INVITE_CAP} invites a day per host, even when they're sent at once`, async () => {
    const players: TestPlayer[] = []
    for (let i = 0; i < DAILY_INVITE_CAP + 2; i++) players.push(await createPlayer(game))
    signIn(cohost)
    for (const p of players.slice(0, DAILY_INVITE_CAP - 2)) {
      expect((await invitePlayer({ tournamentId: t.id, handle: p.handle })).ok).toBe(true)
    }
    // Three at once with two left: exactly two get through.
    const last = await Promise.all(
      players
        .slice(DAILY_INVITE_CAP - 2, DAILY_INVITE_CAP + 1)
        .map((p) => invitePlayer({ tournamentId: t.id, handle: p.handle }))
    )
    expect(last.filter((r) => r.ok)).toHaveLength(2)
    expect(last.find((r) => !r.ok)).toMatchObject({ error: expect.stringContaining("Try again tomorrow") })
    expect(await db.select().from(hostInvites)).toHaveLength(DAILY_INVITE_CAP)

    // A day later the host can invite again.
    await db.update(hostInvites).set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) })
    expect((await invitePlayer({ tournamentId: t.id, handle: players.at(-1)!.handle })).ok).toBe(true)
  })
})
