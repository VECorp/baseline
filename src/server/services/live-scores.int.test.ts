// Live scoring: an umpire (or the players) taps who won each point; the last
// point records the result and the winner moves on in the bracket.
import { and, asc, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import type { Side } from "@/engine/tennis-score"
import { db } from "@/lib/db"
import { liveScores, matches } from "@/lib/db/schema"
import { createPlayer, createTournamentFor, divisionsOf, registerPaid, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { publishDivision } from "./bracket-admin"
import { generateBrackets } from "./brackets"
import {
  changeLiveScore,
  recordLiveResult,
  SCORE_MOVED_ON,
  scorerRoleFor,
  setMatchUmpire,
  startLiveScore,
} from "./live-scores"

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
  return { t, players, match, division }
}

/** Taps points one at a time, the way the umpire's screen does. */
async function play(matchId: string, points: Side[], start: number, actorId: string) {
  let n = start
  for (const point of points) {
    await changeLiveScore({ matchId, change: { point }, pointsPlayed: n, actorId, now: new Date() })
    n++
  }
  return n
}

const set = (side: Side) => Array.from({ length: 24 }, () => side)

describe("live scores", () => {
  beforeEach(resetDatabase)

  it("records the result and moves the winner on when the last point is won", async () => {
    const { players, match } = await readyMatch()
    const umpire = players[0].id
    await startLiveScore({ matchId: match.id, firstServer: "a", actorId: umpire, now: new Date() })
    const n = await play(match.id, set("b"), 0, umpire)
    const [halfway] = await db.select().from(matches).where(eq(matches.id, match.id))
    expect(halfway.resultType).toBeNull()

    await play(match.id, set("b"), n, umpire)
    const [done] = await db.select().from(matches).where(eq(matches.id, match.id))
    expect(done).toMatchObject({ status: "completed", resultType: "played", winnerEntryId: match.entryBId })
    expect(done.score).toEqual({ mode: "series", a: 0, b: 2 })
    const [live] = await db.select().from(liveScores).where(eq(liveScores.matchId, match.id))
    expect(live.finishedAt).not.toBeNull()
    expect(live.points).toHaveLength(48)

    // Nothing more can be scored, and recording again changes nothing.
    await expect(
      changeLiveScore({ matchId: match.id, change: { point: "a" }, pointsPlayed: 48, actorId: umpire, now: new Date() })
    ).rejects.toThrow(/over/)
    await recordLiveResult(match.id, umpire, new Date())
  })

  it("takes back the last point, and refuses a tap from a screen that's behind", async () => {
    const { players, match } = await readyMatch()
    const actorId = players[0].id
    await startLiveScore({ matchId: match.id, firstServer: "b", actorId, now: new Date() })
    await play(match.id, ["a", "a"], 0, actorId)
    await expect(
      changeLiveScore({ matchId: match.id, change: { point: "b" }, pointsPlayed: 1, actorId, now: new Date() })
    ).rejects.toThrow(SCORE_MOVED_ON)
    await changeLiveScore({ matchId: match.id, change: { undo: true }, pointsPlayed: 2, actorId, now: new Date() })
    const [live] = await db.select().from(liveScores).where(eq(liveScores.matchId, match.id))
    expect(live.points).toEqual(["a"])
    expect(live.firstServer).toBe("b")
  })

  it("lets the players score when there's no umpire, and only the umpire once there is", async () => {
    const { players, match } = await readyMatch()
    const roles = await Promise.all(players.map((p) => scorerRoleFor(p.id, match.id)))
    // Two of the four players are in this match.
    expect(roles.filter((r) => r === "player")).toHaveLength(2)
    expect(roles.filter((r) => r === null)).toHaveLength(2)

    const outsider = players[roles.indexOf(null)]
    await setMatchUmpire(match.id, outsider.id)
    expect(await scorerRoleFor(outsider.id, match.id)).toBe("umpire")
    expect(await scorerRoleFor(players[roles.indexOf("player")].id, match.id)).toBeNull()
  })

  it("won't score a match whose players aren't known yet", async () => {
    const { division, players } = await readyMatch()
    const [final] = await db
      .select()
      .from(matches)
      .where(and(eq(matches.divisionId, division.id), eq(matches.status, "pending")))
      .limit(1)
    await expect(
      startLiveScore({ matchId: final.id, firstServer: "a", actorId: players[0].id, now: new Date() })
    ).rejects.toThrow(/both players/)
  })
})
