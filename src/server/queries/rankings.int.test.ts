// Rankings end to end: real brackets played to a finish, then ranked the ATP way.
import { and, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { divisions, entries, entryMembers, placements, gameFormats } from "@/lib/db/schema"
import { publishDivision } from "@/server/services/bracket-admin"
import { generateBrackets } from "@/server/services/brackets"
import { resetDatabase } from "@/test/db"
import {
  createPlayer,
  createTournamentFor,
  divisionsOf,
  playDivision,
  registerFree,
  seedGame,
  type TestGame,
  type TestPlayer,
} from "@/test/fixtures"
import { getPlayerRanks, getRankings } from "./rankings"

const DAY = 24 * 60 * 60 * 1000
const WEEK = 7 * DAY

async function playersFor(game: TestGame, count: number) {
  const players: TestPlayer[] = []
  for (let i = 0; i < count; i++) players.push(await createPlayer(game))
  return players
}

/** A bracket of `players` in `format`, played to a finish (the first-listed side wins each match). */
async function playBracket(game: TestGame, format: string, players: TestPlayer[]) {
  const t = await createTournamentFor(game, { format, maxEntries: 64 })
  for (const p of players) await registerFree(t, p)
  await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
  const [division] = await divisionsOf(t.id)
  await publishDivision(t.id, division.id, null, new Date())
  await playDivision(division.id)
  const [done] = await divisionsOf(t.id)
  expect(done.status).toBe("completed")
  return done
}

async function finishedAgo(divisionId: string, ms: number) {
  await db
    .update(divisions)
    .set({ completedAt: new Date(Date.now() - ms) })
    .where(eq(divisions.id, divisionId))
}

/** Who finished `place` in a division. */
async function placed(divisionId: string, place: number) {
  return db
    .select({ userId: entryMembers.userId, entryId: placements.entryId })
    .from(placements)
    .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
    .where(and(eq(placements.divisionId, divisionId), eq(placements.placeFrom, place)))
}

describe("rankings", () => {
  beforeEach(resetDatabase)

  it("gives each finish its share of what the bracket is worth", async () => {
    const game = await seedGame()
    const division = await playBracket(game, "Singles", await playersFor(game, 8))

    // An 8-player bracket is worth 250: the final gets 65%, the semis 40% and the quarters 20%.
    const rows = await getRankings()
    expect(rows.map((r) => r.points)).toEqual([250, 163, 100, 100, 50, 50, 50, 50])
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 3, 5, 5, 5, 5])
    const [winner] = await placed(division.id, 1)
    expect(rows[0].userId).toBe(winner.userId)
    expect(rows.every((r) => r.events === 1 && r.previousRank === null)).toBe(true)
  })

  it("gives both players on a team the team's points, in the overall and that format's rankings", async () => {
    const game = await seedGame()
    await playBracket(game, "Doubles", await playersFor(game, 8))

    // Four teams: a 100-point bracket, with each partner getting the team's points.
    const rows = await getRankings()
    expect(rows.map((r) => r.points)).toEqual([100, 100, 65, 65, 40, 40, 40, 40])
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3, 3, 5, 5, 5, 5])

    const formats = await db.select().from(gameFormats).where(eq(gameFormats.gameId, game.id))
    const duos = formats.find((f) => f.name === "Doubles")!
    const solo = formats.find((f) => f.name === "Singles")!
    expect(await getRankings({ formatId: duos.id })).toHaveLength(8)
    expect(await getRankings({ formatId: solo.id })).toEqual([])
  })

  it("adds up a player's best results across formats, and finds their rank", async () => {
    const game = await seedGame()
    const [both, ...soloOnly] = await playersFor(game, 4)
    await playBracket(game, "Singles", [both, ...soloOnly])
    await playBracket(game, "Doubles", [both, ...(await playersFor(game, 3))])

    const formats = await db.select().from(gameFormats).where(eq(gameFormats.gameId, game.id))
    const byFormat = await Promise.all(
      ["Singles", "Doubles"].map(async (name) => {
        const rows = await getRankings({ formatId: formats.find((f) => f.name === name)!.id })
        return rows.find((r) => r.userId === both.id)!.points
      })
    )
    const overall = await getRankings()
    const mine = overall.find((r) => r.userId === both.id)!
    expect(mine.points).toBe(byFormat[0] + byFormat[1])
    expect(mine.events).toBe(2)
    expect(overall).toHaveLength(7)

    const ranks = await getPlayerRanks([both.id, soloOnly[0].id])
    expect(ranks.get(both.id)).toEqual({ rank: mine.rank, points: mine.points })
    expect(ranks.size).toBe(2)
    expect((await getPlayerRanks(["nobody"])).size).toBe(0)
  })

  it("drops results after 52 weeks, and shows who moved since last week", async () => {
    const game = await seedGame()
    const [old, earlier, recent] = [await playersFor(game, 4), await playersFor(game, 4), await playersFor(game, 4)]
    await finishedAgo((await playBracket(game, "Singles", old)).id, 53 * WEEK)
    await finishedAgo((await playBracket(game, "Singles", earlier)).id, 51 * WEEK)
    await finishedAgo((await playBracket(game, "Singles", recent)).id, 2 * DAY)

    const rows = await getRankings()
    const ids = (players: TestPlayer[]) => players.map((p) => p.id).sort()
    expect(rows.map((r) => r.userId).sort()).toEqual([...ids(earlier), ...ids(recent)].sort())
    // A week ago only the earlier bracket counted; the recent one's players are new.
    for (const row of rows) {
      if (earlier.some((p) => p.id === row.userId)) expect(row.previousRank).not.toBeNull()
      else expect(row.previousRank).toBeNull()
    }
    // The earlier winner led alone last week and now shares first with the recent winner.
    const earlierWinner = rows.find((r) => r.points === 100 && r.previousRank !== null)!
    expect(earlierWinner).toMatchObject({ rank: 1, previousRank: 1 })
  })

  it("takes a disqualified entry's points away without making the bracket smaller", async () => {
    const game = await seedGame()
    const division = await playBracket(game, "Singles", await playersFor(game, 4))
    const [winner] = await placed(division.id, 1)
    await db.update(entries).set({ status: "disqualified" }).where(eq(entries.id, winner.entryId))

    const rows = await getRankings()
    expect(rows.map((r) => r.userId)).not.toContain(winner.userId)
    // Still a 4-player bracket: the finalist keeps 65 of its 100.
    expect(rows.map((r) => r.points)).toEqual([65, 40, 40])
  })
})
