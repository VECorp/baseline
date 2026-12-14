// Free-points predictions: people put points on a player, the pool is split
// among those who picked the winner once the result is in.
import { and, asc, eq, inArray } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { STARTING_POINTS } from "@/engine/predictions"
import { db } from "@/lib/db"
import { entryMembers, matches } from "@/lib/db/schema"
import { createPlayer, createTournamentFor, divisionsOf, registerPaid, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { publishDivision } from "./bracket-admin"
import { generateBrackets } from "./brackets"
import { changeLiveScore, startLiveScore } from "./live-scores"
import { placePrediction, pointsFor } from "./predictions"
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
  return { t, game, players, match, division, fans }
}

const now = () => new Date()

describe("predictions", () => {
  beforeEach(resetDatabase)

  it("splits the pool among the people who picked the winner", async () => {
    const { t, match, division, fans } = await readyMatch()
    const [a, b] = [match.entryAId!, match.entryBId!]
    await placePrediction({ userId: fans[0].id, matchId: match.id, entryId: a, stake: 100, now: now() })
    await placePrediction({ userId: fans[1].id, matchId: match.id, entryId: b, stake: 200, now: now() })
    await placePrediction({ userId: fans[2].id, matchId: match.id, entryId: b, stake: 100, now: now() })

    const before = await pointsFor(db, fans[0].id, now())
    expect(before).toMatchObject({ balance: STARTING_POINTS - 100, inPlay: 100, net: 0 })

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
    expect(await pointsFor(db, fans[0].id, now())).toMatchObject({
      balance: STARTING_POINTS + 300,
      inPlay: 0,
      net: 300,
    })
    expect(await pointsFor(db, fans[1].id, now())).toMatchObject({ balance: STARTING_POINTS - 200, net: -200 })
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
    expect((await pointsFor(db, fans[1].id, now())).inPlay).toBe(400)
  })
})
