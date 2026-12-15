// Predictions: members put points (given by admins) on a player, the pool is
// split among those who picked the winner once the result is in, and points
// can be traded for rewards an admin hands over.
import { and, asc, eq, inArray } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { entryMembers, matches } from "@/lib/db/schema"
import { createPlayer, createTournamentFor, divisionsOf, registerPaid, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { publishDivision } from "./bracket-admin"
import { generateBrackets } from "./brackets"
import { changeLiveScore, startLiveScore } from "./live-scores"
import {
  addPredictionMember,
  decideRedemption,
  grantPoints,
  redeemReward,
  removePredictionMember,
  saveReward,
} from "./prediction-club"
import { NOT_A_MEMBER, placePrediction, pointsFor } from "./predictions"
import { saveMatchResult } from "./results"
import type { MatchKey } from "@/engine"

async function readyMatch() {
  const game = await seedGame()
  const t = await createTournamentFor(game, { format: "Singles" })
  const players = await Promise.all(Array.from({ length: 4 }, () => createPlayer(game)))
  for (const p of players) await registerPaid(t, p)
  await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
  const [division] = await divisionsOf(t.id)
  await publishDivision(t.id, division.id, null, new Date())
  const [match] = await db
    .select()
    .from(matches)
    .where(and(eq(matches.divisionId, division.id), eq(matches.status, "ready")))
    .orderBy(asc(matches.round), asc(matches.position))
    .limit(1)
  const fans = await Promise.all(Array.from({ length: 3 }, () => createPlayer(game)))
  const admin = await createPlayer(game)
  for (const person of [...fans, ...players])
    await addPredictionMember({ userId: person.id, adminId: admin.id, grant: GRANT, note: null, now: new Date() })
  return { t, game, players, match, division, fans, admin }
}

const GRANT = 1000

const now = () => new Date()

describe("predictions", () => {
  beforeEach(resetDatabase)

  it("splits the pool among the people who picked the winner", async () => {
    const { t, match, division, fans } = await readyMatch()
    const [a, b] = [match.entryAId!, match.entryBId!]
    await placePrediction({ userId: fans[0].id, matchId: match.id, entryId: a, stake: 100, now: now() })
    await placePrediction({ userId: fans[1].id, matchId: match.id, entryId: b, stake: 200, now: now() })
    await placePrediction({ userId: fans[2].id, matchId: match.id, entryId: b, stake: 100, now: now() })

    const before = await pointsFor(db, fans[0].id)
    expect(before).toMatchObject({ balance: GRANT - 100, inPlay: 100, net: 0 })

    await saveMatchResult({
      tournamentId: t.id,
      divisionId: division.id,
      matchKey: match.key as MatchKey,
      input: { type: "played", winner: a, score: { mode: "series", a: 2, b: 0 } },
      expectedRevision: (await divisionsOf(t.id))[0].revision,
      confirmInvalidate: [],
      actorId: null,
      now: now(),
    })
    // 400 points in the pool and only 100 on the winner: they get all 400 (4x, under the 5x cap).
    expect(await pointsFor(db, fans[0].id)).toMatchObject({
      balance: GRANT + 300,
      inPlay: 0,
      net: 300,
    })
    expect(await pointsFor(db, fans[1].id)).toMatchObject({ balance: GRANT - 200, net: -200 })
  })

  it("keeps players off their own match, and closes at the first point", async () => {
    const { match, fans } = await readyMatch()
    const [player] = await db
      .select({ userId: entryMembers.userId })
      .from(entryMembers)
      .where(inArray(entryMembers.entryId, [match.entryAId!]))
    await expect(
      placePrediction({ userId: player.userId, matchId: match.id, entryId: match.entryAId!, stake: 50, now: now() })
    ).rejects.toThrow(/playing in/)

    await startLiveScore({ matchId: match.id, firstServer: "a", actorId: player.userId, now: now() })
    // Choosing who serves doesn't close it; the first point does.
    await placePrediction({ userId: fans[0].id, matchId: match.id, entryId: match.entryAId!, stake: 50, now: now() })
    await changeLiveScore({
      matchId: match.id,
      change: { point: "a" },
      pointsPlayed: 0,
      actorId: player.userId,
      now: now(),
    })
    await expect(
      placePrediction({ userId: fans[1].id, matchId: match.id, entryId: match.entryBId!, stake: 50, now: now() })
    ).rejects.toThrow(/started/)
  })

  it("can't spend more than they have or more than the per-match limit", async () => {
    const { match, fans } = await readyMatch()
    await placePrediction({ userId: fans[0].id, matchId: match.id, entryId: match.entryAId!, stake: 400, now: now() })
    await expect(
      placePrediction({ userId: fans[0].id, matchId: match.id, entryId: match.entryBId!, stake: 200, now: now() })
    ).rejects.toThrow(/100 more points/)
    // Two taps at once can't both go through.
    const results = await Promise.allSettled(
      Array.from({ length: 3 }, () =>
        placePrediction({ userId: fans[1].id, matchId: match.id, entryId: match.entryAId!, stake: 200, now: now() })
      )
    )
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2)
    expect((await pointsFor(db, fans[1].id)).inPlay).toBe(400)
  })

  it("lets only members predict, with the points admins give them", async () => {
    const { match, fans, admin, game } = await readyMatch()
    const outsider = await createPlayer(game)
    await expect(
      placePrediction({ userId: outsider.id, matchId: match.id, entryId: match.entryAId!, stake: 50, now: now() })
    ).rejects.toThrow(NOT_A_MEMBER)

    await grantPoints({ userId: fans[0].id, amount: 250, note: "Season bonus", adminId: admin.id, now: now() })
    expect((await pointsFor(db, fans[0].id)).balance).toBe(GRANT + 250)
    await expect(
      grantPoints({ userId: fans[0].id, amount: -5000, note: null, adminId: admin.id, now: now() })
    ).rejects.toThrow(/only have/)

    await removePredictionMember(fans[0].id, now())
    await expect(
      placePrediction({ userId: fans[0].id, matchId: match.id, entryId: match.entryAId!, stake: 50, now: now() })
    ).rejects.toThrow(NOT_A_MEMBER)
    // Added back, they keep what they had.
    await addPredictionMember({ userId: fans[0].id, adminId: admin.id, grant: 0, note: null, now: now() })
    expect((await pointsFor(db, fans[0].id)).balance).toBe(GRANT + 250)
  })

  it("trades points for a reward, and gives them back if it's canceled", async () => {
    const { fans, admin } = await readyMatch()
    const shirt = await saveReward(null, { name: "Club shirt", description: null, cost: 600, stock: 1, active: true })
    const first = await redeemReward({ userId: fans[0].id, rewardId: shirt, note: "Size M", now: now() })
    expect((await pointsFor(db, fans[0].id)).balance).toBe(GRANT - 600)
    // The last one is gone.
    await expect(redeemReward({ userId: fans[1].id, rewardId: shirt, note: null, now: now() })).rejects.toThrow(
      /out of stock/
    )
    await expect(redeemReward({ userId: fans[0].id, rewardId: shirt, note: null, now: now() })).rejects.toThrow(
      /out of stock|need 600/
    )

    await decideRedemption({ id: first.id, status: "canceled", adminId: admin.id, now: now() })
    expect((await pointsFor(db, fans[0].id)).balance).toBe(GRANT)
    // Stock is back, so someone else can have it.
    const second = await redeemReward({ userId: fans[1].id, rewardId: shirt, note: null, now: now() })
    await decideRedemption({ id: second.id, status: "fulfilled", adminId: admin.id, now: now() })
    await expect(
      decideRedemption({ id: second.id, status: "canceled", adminId: admin.id, now: now() })
    ).rejects.toThrow(/already/)
    expect((await pointsFor(db, fans[1].id)).balance).toBe(GRANT - 600)
  })
})
