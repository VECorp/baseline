import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { playerRatings, tournaments } from "@/lib/db/schema"
import { getPlayerRating, getRatingBoard } from "@/server/queries/ratings"
import { createPlayer, createTournamentFor, divisionsOf, playDivision, registerFree, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { publishDivision } from "./bracket-admin"
import { generateBrackets } from "./brackets"
import { assertCanRegister } from "./registration"

describe("Baseline Rating", () => {
  beforeEach(async () => {
    await resetDatabase()
  })

  it("starts each player from their profile, higher for a stronger NTRP level, and provisional", async () => {
    const game = await seedGame()
    const newcomer = await createPlayer(game, { skill: 0, debutYear: 2026 })
    const veteran = await createPlayer(game, { skill: 5, debutYear: 2005 })
    const low = (await getPlayerRating(newcomer.id))!
    const high = (await getPlayerRating(veteran.id))!
    expect(high.rating).toBeGreaterThan(low.rating)
    expect(low).toMatchObject({ matches: 0, provisional: true })
    expect(low.tier.key).toBe("futures")
    expect(high.rating).toBeGreaterThanOrEqual(8)
  })

  it("rebuilds from results: winners rise, losers fall, and the board ranks them", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", maxEntries: 4 })
    const players = await Promise.all([1, 2, 3, 4].map(() => createPlayer(game, { skill: 2 })))
    for (const p of players) await registerFree(t, p)
    await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
    const [division] = await divisionsOf(t.id)
    await publishDivision(t.id, division!.id, null, new Date())
    await playDivision(division!.id)

    const rows = await db.select().from(playerRatings).where(eq(playerRatings.gameId, game.id))
    expect(rows).toHaveLength(4)
    const champion = rows.find((r) => r.wins === 2)!
    const winless = rows.filter((r) => r.wins === 0)
    expect(champion.losses).toBe(0)
    for (const r of winless) expect(champion.rating).toBeGreaterThan(r.rating)
    for (const r of rows) expect(r.deviation).toBeLessThan(2.5)

    const board = await getRatingBoard()
    expect(board[0]!.userId).toBe(champion.userId)
    expect(board[0]!.rank).toBe(1)
  })

  it("keeps players rated above a tournament's level out, and lets anyone at or below it in", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles" })
    await db.update(tournaments).set({ tier: "futures" }).where(eq(tournaments.id, t.id))
    const [futures] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    const beginner = await createPlayer(game, { skill: 0, debutYear: 2026 })
    const strong = await createPlayer(game, { skill: 5, debutYear: 2005 })

    await expect(db.transaction((tx) => assertCanRegister(tx, beginner.id, futures!, new Date()))).resolves.toBeTruthy()
    await expect(db.transaction((tx) => assertCanRegister(tx, strong.id, futures!, new Date()))).rejects.toThrow(
      /This is a Futures tournament, for players rated under 5\.00/
    )

    // Open tournaments take everyone.
    await db.update(tournaments).set({ tier: null }).where(eq(tournaments.id, t.id))
    const [open] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    await expect(db.transaction((tx) => assertCanRegister(tx, strong.id, open!, new Date()))).resolves.toBeTruthy()
  })
})
