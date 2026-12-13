import { and, eq, ne } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { resolve } from "@/engine"
import { db } from "@/lib/db"
import {
  divisionEvents,
  entries,
  entryMembers,
  matchParticipants,
  payouts,
  placements,
  playerProfiles,
  playerRatings,
  registrations,
  tournaments,
} from "@/lib/db/schema"
import { getGameStats, getHeadToHead, listRivalries } from "@/server/queries/player-history"
import {
  createPlayer,
  createTournamentFor,
  divisionsOf,
  playDivision,
  registerPaid,
  seedGame,
  type TestPlayer,
} from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { editDivision, publishDivision } from "./bracket-admin"
import { loadBracketState } from "./bracket-store"
import { generateBrackets } from "./brackets"
import { cancelTournament, refundRegistration } from "./payments"
import { markPayoutPaid, settlePayoutReview } from "./payouts"
import { previewMatchResult, saveMatchResult } from "./results"

async function setup(count: number, options: Partial<Parameters<typeof createTournamentFor>[1]> = {}) {
  const game = await seedGame()
  const t = await createTournamentFor(game, { format: "Singles", payoutPlaces: [100, 50], ...options })
  const players: TestPlayer[] = []
  // Different skill levels give a clear seeding.
  for (let i = 0; i < count; i++) players.push(await createPlayer(game, { skill: i < count / 2 ? 2 : 0 }))
  for (const p of players) await registerPaid(t, p)
  const summary = await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
  const [division] = await divisionsOf(t.id)
  return { game, t, players, summary, division }
}

async function publish(division: { id: string; tournamentId: string }) {
  await publishDivision(division.tournamentId, division.id, null, new Date())
}

async function registrationOf(entryId: string) {
  const [member] = await db
    .select({ id: entryMembers.registrationId })
    .from(entryMembers)
    .where(eq(entryMembers.entryId, entryId))
  return member.id!
}

async function finalKey(divisionId: string) {
  const { state } = await loadBracketState(db, divisionId)
  return resolve(state).matches.find((m) => m.bracket === "W" && m.round === Math.log2(state.size))!.key
}

describe("brackets", () => {
  beforeEach(resetDatabase)

  it("drafts a bracket from the confirmed players, with byes for the top seeds", async () => {
    const { summary, division } = await setup(6)
    expect(summary).toMatchObject({ divisions: 1, entries: 6, flags: 0 })
    expect(division.status).toBe("draft")
    const { state } = await loadBracketState(db, division.id)
    expect(state.size).toBe(8)
    const byes = resolve(state).matches.filter((m) => m.status === "bye")
    expect(byes).toHaveLength(2)
  })

  it("rejects an edit made against an old version of the bracket", async () => {
    const { division } = await setup(4)
    const { state } = await loadBracketState(db, division.id)
    const [a, b] = state.slots.filter((s): s is string => Boolean(s))
    await expect(
      editDivision(division.tournamentId, division.id, { op: "swap", a, b }, division.revision - 1, null)
    ).rejects.toThrow(/changed/i)
    const done = await editDivision(division.tournamentId, division.id, { op: "swap", a, b }, division.revision, null)
    expect(done.revision).toBe(division.revision + 1)
    const [event] = await db.select().from(divisionEvents).where(eq(divisionEvents.kind, "edit:swap"))
    expect(event.summary).toMatch(/^Swapped .+ and .+$/)
  })

  it("plays through to final standings, payouts, stats and ratings", async () => {
    const { t, division, game } = await setup(4)
    await publish(division)
    expect((await db.select().from(tournaments).where(eq(tournaments.id, t.id)))[0].status).toBe("in_progress")

    await playDivision(division.id)

    const [done] = await divisionsOf(t.id)
    expect(done.status).toBe("completed")
    expect((await db.select().from(tournaments).where(eq(tournaments.id, t.id)))[0].status).toBe("completed")
    const standings = await db.select().from(placements).where(eq(placements.divisionId, division.id))
    expect(standings.map((p) => [p.placeFrom, p.placeTo]).sort()).toEqual([
      [1, 1],
      [2, 2],
      [3, 4],
      [3, 4],
    ])
    const owed = await db.select().from(payouts).where(eq(payouts.divisionId, division.id))
    expect(owed.map((p) => p.amountCents).sort((a, b) => b - a)).toEqual([10000, 5000])
    expect(owed.every((p) => p.status === "owed")).toBe(true)
    // 3 matches, 2 players each.
    expect(await db.select().from(matchParticipants)).toHaveLength(6)
    expect((await db.select().from(playerRatings).where(eq(playerRatings.gameId, game.id))).length).toBe(4)
  })

  it("previews and applies a correction that wipes later results", async () => {
    const { division } = await setup(4)
    await publish(division)
    await playDivision(division.id)
    const { state } = await loadBracketState(db, division.id)
    const semifinal = resolve(state).matches.find((m) => m.round === 1)!
    // The other side wins the series 2-1 instead.
    const loserFirst = semifinal.sides[0] === semifinal.loser
    const flipped = {
      winner: semifinal.loser!,
      type: "played" as const,
      score: { mode: "series" as const, a: loserFirst ? 2 : 1, b: loserFirst ? 1 : 2 },
    }

    const preview = await previewMatchResult(division.tournamentId, division.id, semifinal.key, flipped)
    const final = await finalKey(division.id)
    expect(preview.invalidates.map((i) => i.key)).toEqual([final])

    // Confirming with a stale list is refused, so nothing is lost by surprise.
    const { division: current } = await loadBracketState(db, division.id)
    await expect(
      saveMatchResult({
        tournamentId: division.tournamentId,
        divisionId: division.id,
        matchKey: semifinal.key,
        input: flipped,
        expectedRevision: current.revision,
        confirmInvalidate: [],
        actorId: null,
        now: new Date(),
      })
    ).rejects.toThrow()
    await saveMatchResult({
      tournamentId: division.tournamentId,
      divisionId: division.id,
      matchKey: semifinal.key,
      input: flipped,
      expectedRevision: current.revision,
      confirmInvalidate: [final],
      actorId: null,
      now: new Date(),
    })

    const after = await loadBracketState(db, division.id)
    expect(after.state.results[final]).toBeUndefined()
    expect(after.division.status).toBe("in_progress")
    // The bracket isn't finished anymore, so the owed payouts are withdrawn.
    expect(
      await db
        .select()
        .from(payouts)
        .where(and(eq(payouts.divisionId, division.id), ne(payouts.status, "void")))
    ).toHaveLength(0)
  })

  it("flags paid prizes for review when a result changes, then settles them at the new amounts", async () => {
    const { division, players } = await setup(4)
    const admin = players[0].id
    await publish(division)
    await playDivision(division.id)
    for (const p of await db.select().from(payouts).where(eq(payouts.divisionId, division.id))) {
      await markPayoutPaid(p.tournamentId, p.id, "Cash", admin, new Date())
    }

    // The final goes the other way.
    const { division: before, state } = await loadBracketState(db, division.id)
    const final = resolve(state).byKey.get(await finalKey(division.id))!
    await saveMatchResult({
      tournamentId: division.tournamentId,
      divisionId: division.id,
      matchKey: final.key,
      input: {
        winner: final.loser!,
        type: "played",
        score: final.sides[0] === final.loser ? { mode: "series", a: 2, b: 0 } : { mode: "series", a: 0, b: 2 },
      },
      expectedRevision: before.revision,
      confirmInvalidate: [],
      actorId: null,
      now: new Date(),
    })

    const review = await db.select().from(payouts).where(eq(payouts.status, "needs_review"))
    expect(review).toHaveLength(2)
    for (const row of review)
      await settlePayoutReview(row.tournamentId, row.id, "Sorted out over Discord", admin, new Date())
    const settled = await db.select().from(payouts).where(ne(payouts.status, "void"))
    const champion = settled.find((p) => p.entryId === final.loser)!
    expect(champion).toMatchObject({ status: "paid", placeFrom: 1, amountCents: 10000 })
    const runnerUp = settled.find((p) => p.entryId === final.winner)!
    expect(runnerUp).toMatchObject({ status: "paid", placeFrom: 2, amountCents: 5000 })
  })

  it("leaves a canceled tournament's bracket as it was when a leftover spot is refunded", async () => {
    const { division, players, t } = await setup(4)
    await publish(division)
    await cancelTournament(t.id, "Servers went down", { actorId: players[0].id, kind: "admin" }, new Date())
    // A spot the cancellation couldn't refund (say the card refund failed), refunded by hand later.
    const { state } = await loadBracketState(db, division.id)
    const registrationId = await registrationOf(resolve(state).matches[0].sides[0] as string)
    await db.update(registrations).set({ status: "confirmed" }).where(eq(registrations.id, registrationId))
    const before = await loadBracketState(db, division.id)

    await refundRegistration(t.id, registrationId, { reason: null, actorId: null, notify: false })
    const [row] = await db.select().from(registrations).where(eq(registrations.id, registrationId))
    expect(row.status).toBe("refunded")
    expect(await loadBracketState(db, division.id)).toEqual(before)
  })

  it("takes a refunded player out of the bracket: a bye before they play, a walkover after", async () => {
    const { division } = await setup(4)
    await publish(division)
    const { state } = await loadBracketState(db, division.id)
    const firstRound = resolve(state).matches.filter((m) => m.round === 1)
    const [unplayed, played] = firstRound

    // Before playing: their opponent gets a bye and their entry is gone.
    await refundRegistration(division.tournamentId, await registrationOf(unplayed.sides[1] as string), {
      reason: null,
      actorId: null,
      notify: false,
    })
    const afterRemoval = resolve((await loadBracketState(db, division.id)).state).byKey.get(unplayed.key)!
    expect(afterRemoval.status).toBe("bye")
    expect(
      await db
        .select()
        .from(entries)
        .where(eq(entries.id, unplayed.sides[1] as string))
    ).toHaveLength(0)

    // After playing: they withdraw, so their next match is a walkover.
    await playDivision(division.id, { limit: 1 })
    const winner = resolve((await loadBracketState(db, division.id)).state).byKey.get(played.key)!.winner as string
    await refundRegistration(division.tournamentId, await registrationOf(winner), {
      reason: null,
      actorId: null,
      notify: false,
    })
    const final = resolve((await loadBracketState(db, division.id)).state).byKey.get(await finalKey(division.id))!
    expect(final.walkover).toBe(true)
    expect(final.winner).toBe(afterRemoval.winner)
  })

  it("answers head-to-head and game stats from the results", async () => {
    const { division, players } = await setup(2)
    await publish(division)
    await playDivision(division.id)
    const [a, b] = players as [TestPlayer, TestPlayer]
    const h2h = await getHeadToHead(a.id, b.id)
    expect(h2h.wins + h2h.losses).toBe(1)
    expect(h2h.matches).toHaveLength(1)
    const stats = await getGameStats(a.id)
    expect(stats).toMatchObject({ tournaments: 1 })
    expect(stats!.wins + stats!.losses).toBe(1)
    // The fixtures sweep every series 2-0.
    expect(stats!.gamesWon! + stats!.gamesLost!).toBe(2)
    // Each match also tags the court surface.
    expect(h2h.matches[0]).toHaveProperty("surface")
  })

  it("lists each rivalry once with its record, leaving out players who aren't public", async () => {
    const { division, players } = await setup(2)
    await publish(division)
    await playDivision(division.id)
    const [a, b] = players as [TestPlayer, TestPlayer]
    const rivalries = await listRivalries()
    expect(rivalries).toHaveLength(1)
    const [rivalry] = rivalries
    expect(rivalry.matches).toBe(1)
    expect(rivalry.wins + rivalry.losses).toBe(1)
    expect(rivalry.players.map((p) => p.userId).sort()).toEqual([a.id, b.id].sort())
    // The record reads from the first player's side.
    const h2h = await getHeadToHead(rivalry.players[0].userId, rivalry.players[1].userId)
    expect([rivalry.wins, rivalry.losses]).toEqual([h2h.wins, h2h.losses])

    await db.update(playerProfiles).set({ approvedAt: null }).where(eq(playerProfiles.userId, a.id))
    expect(await listRivalries()).toEqual([])
  })
})
