import { and, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { db } from "@/lib/db"
import {
  entries,
  entryMembers,
  notifications,
  playerGames,
  registrations,
  skillLevels,
  waitlistEntries,
} from "@/lib/db/schema"
import { resolve } from "@/engine"
import { sendEmailSafely } from "@/lib/email/send"
import { resetDatabase } from "@/test/db"
import { loadBracketState } from "./bracket-store"
import { generateBrackets } from "./brackets"
import {
  createPlayer,
  createTournamentFor,
  divisionsOf,
  registerFree,
  registerPaid,
  seedGame,
  turnOnManualPayments,
} from "@/test/fixtures"
import { refundRegistration } from "./payments"
import { startRegistration } from "./registration"
import {
  fillAllOpenSpots,
  fillOpenSpots,
  getWaitlistStanding,
  joinWaitlist,
  leaveWaitlist,
  OFFER_HOURS,
} from "./waitlist"

const HOUR = 3_600_000

async function registrationOf(tournamentId: string, userId: string) {
  const [row] = await db
    .select()
    .from(registrations)
    .where(
      and(
        eq(registrations.tournamentId, tournamentId),
        eq(registrations.userId, userId),
        eq(registrations.status, "confirmed")
      )
    )
  return row
}

describe("the wait list", () => {
  beforeEach(async () => {
    await resetDatabase()
    vi.mocked(sendEmailSafely).mockClear()
  })

  it("lets people wait for a full tournament, in order, and only when it is full", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 2, fee: 0, payoutPlaces: [] })
    const [a, b, first, second] = await Promise.all(Array.from({ length: 4 }, () => createPlayer(game)))
    const now = new Date()

    // Room left: register instead.
    await expect(joinWaitlist({ userId: first.id }, t.id, now)).rejects.toThrow(/still room/i)
    await registerFree(t, a)
    await registerFree(t, b)
    // Registered players have no need for it.
    await expect(joinWaitlist({ userId: a.id }, t.id, now)).rejects.toThrow(/already registered/i)

    expect(await joinWaitlist({ userId: first.id }, t.id, now)).toEqual({ position: 1, offerExpiresAt: null })
    expect(await joinWaitlist({ userId: second.id }, t.id, now)).toEqual({ position: 2, offerExpiresAt: null })
    // Repeating it keeps their place.
    expect(await joinWaitlist({ userId: first.id }, t.id, now)).toEqual({ position: 1, offerExpiresAt: null })
  })

  it("moves the first person in line into a spot that opens, seeded by their rank today, and tells them", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 2, fee: 0, payoutPlaces: [] })
    const [a, b, first, second] = await Promise.all([
      createPlayer(game),
      createPlayer(game),
      createPlayer(game, { skill: 1 }),
      createPlayer(game),
    ])
    const dropped = await registerFree(t, a)
    await registerFree(t, b)
    const now = new Date()
    await joinWaitlist({ userId: first.id }, t.id, now)
    await joinWaitlist({ userId: second.id }, t.id, now)

    // They climb the ladder while waiting: the seed uses the rank they have when they get in.
    const [master] = await db
      .select()
      .from(skillLevels)
      .where(eq(skillLevels.id, game.levels.at(-1)!.id))
    await db.update(playerGames).set({ skillLevelId: master.id }).where(eq(playerGames.userId, first.id))

    await refundRegistration(t.id, dropped, { reason: "Dropped out", actorId: null })

    const got = await registrationOf(t.id, first.id)
    expect(got).toMatchObject({ status: "confirmed", mode: "solo" })
    expect(got.profileSnapshot.skillRank).toBe(master.rank)
    expect(await registrationOf(t.id, second.id)).toBeUndefined()
    expect(await getWaitlistStanding(first.id, t.id)).toBeNull()
    expect(await getWaitlistStanding(second.id, t.id)).toEqual({ position: 1, offerExpiresAt: null })

    expect(vi.mocked(sendEmailSafely)).toHaveBeenCalledWith(expect.objectContaining({ to: first.email }))
    const [note] = await db.select().from(notifications).where(eq(notifications.userId, first.id))
    expect(note.title).toMatch(/you're in/i)
  })

  it("holds a spot for a paid entry, then passes it on if nobody takes it", async () => {
    const game = await seedGame()
    await turnOnManualPayments()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 2, fee: 10, payoutPlaces: [] })
    const [a, b, first, second, outsider] = await Promise.all(Array.from({ length: 5 }, () => createPlayer(game)))
    const dropped = await registerPaid(t, a)
    await registerPaid(t, b)
    const now = new Date()
    await joinWaitlist({ userId: first.id }, t.id, now)
    await joinWaitlist({ userId: second.id }, t.id, now)

    await refundRegistration(t.id, dropped, { reason: null, actorId: null })

    // Offered, not registered: they pay as usual. Nobody else can take it meanwhile.
    const standing = await getWaitlistStanding(first.id, t.id)
    expect(standing?.offerExpiresAt).not.toBeNull()
    expect(await registrationOf(t.id, first.id)).toBeUndefined()
    await expect(
      startRegistration({ userId: outsider.id, email: outsider.email }, t.id, { kind: "solo" }, now)
    ).rejects.toThrow(/filled up/i)

    // The offer runs out: it moves on to the next person in line.
    const later = new Date(now.getTime() + (OFFER_HOURS + 1) * HOUR)
    await fillAllOpenSpots(later)
    expect(await getWaitlistStanding(first.id, t.id)).toBeNull()
    expect((await getWaitlistStanding(second.id, t.id))?.offerExpiresAt).not.toBeNull()
  })

  it("lets the person offered a spot register for it", async () => {
    const game = await seedGame()
    await turnOnManualPayments()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 2, fee: 10, payoutPlaces: [] })
    const [a, b, first] = await Promise.all([createPlayer(game), createPlayer(game), createPlayer(game)])
    const dropped = await registerPaid(t, a)
    await registerPaid(t, b)
    const now = new Date()
    await joinWaitlist({ userId: first.id }, t.id, now)
    await refundRegistration(t.id, dropped, { reason: null, actorId: null })

    const outcome = await startRegistration({ userId: first.id, email: first.email }, t.id, { kind: "solo" }, now, {
      payWith: "manual",
    })
    expect(outcome.status).toBe("reserved")
    // Their place in line is used up.
    expect(await getWaitlistStanding(first.id, t.id)).toBeNull()
  })

  it("gives the spot to the next person when someone leaves while it is held for them", async () => {
    const game = await seedGame()
    await turnOnManualPayments()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 2, fee: 10, payoutPlaces: [] })
    const [a, b, first, second] = await Promise.all(Array.from({ length: 4 }, () => createPlayer(game)))
    const dropped = await registerPaid(t, a)
    await registerPaid(t, b)
    const now = new Date()
    await joinWaitlist({ userId: first.id }, t.id, now)
    await joinWaitlist({ userId: second.id }, t.id, now)
    await refundRegistration(t.id, dropped, { reason: null, actorId: null })

    await leaveWaitlist({ userId: first.id }, t.id, now)

    expect(await getWaitlistStanding(first.id, t.id)).toBeNull()
    expect((await getWaitlistStanding(second.id, t.id))?.offerExpiresAt).not.toBeNull()
  })

  it("leaves a spot nobody takes open, so the bracket goes ahead with one fewer", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 4, fee: 0, payoutPlaces: [] })
    const players = await Promise.all(Array.from({ length: 4 }, () => createPlayer(game)))
    const ids = []
    for (const p of players) ids.push(await registerFree(t, p))
    await refundRegistration(t.id, ids[0], { reason: null, actorId: null })

    // Nobody is waiting: nothing happens, the spot stays open.
    expect(await fillOpenSpots(t.id, new Date())).toBe(0)
    const confirmed = await db
      .select()
      .from(registrations)
      .where(and(eq(registrations.tournamentId, t.id), eq(registrations.status, "confirmed")))
    expect(confirmed).toHaveLength(3)
    expect(await db.select().from(waitlistEntries).where(eq(waitlistEntries.tournamentId, t.id))).toHaveLength(0)
  })

  it("drafts the bracket with a bye for an open spot, and seeds a player who came off the wait list by rank", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 4, fee: 0, payoutPlaces: [] })
    const players = await Promise.all([0, 1, 2, 3].map((skill) => createPlayer(game, { skill })))
    const ids = []
    for (const p of players) ids.push(await registerFree(t, p))
    const waiting = await createPlayer(game, { skill: 7 })
    await joinWaitlist({ userId: waiting.id }, t.id, new Date())
    await refundRegistration(t.id, ids[3], { reason: null, actorId: null })
    expect(await registrationOf(t.id, waiting.id)).toBeDefined()

    // Another drop with nobody left to take the spot: three players play, one gets a bye.
    await refundRegistration(t.id, ids[0], { reason: null, actorId: null })
    await generateBrackets(t.id, { actorId: null, auto: true }, new Date())
    const [division] = await divisionsOf(t.id)
    const { state } = await loadBracketState(db, division.id)
    expect(state.size).toBe(4)
    expect(resolve(state).matches.filter((m) => m.status === "bye")).toHaveLength(1)
    // The Master+ player who was waiting is the top seed.
    const [top] = await db
      .select({ userId: entryMembers.userId })
      .from(entries)
      .innerJoin(entryMembers, eq(entryMembers.entryId, entries.id))
      .where(and(eq(entries.divisionId, division.id), eq(entries.seed, 1)))
    expect(top.userId).toBe(waiting.id)
  })
})
