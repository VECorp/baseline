// What every Baseline database starts with: the settings row, League of Legends
// and Baseline's official host. Every tournament belongs to a host, and a canceled
// tournament records who canceled it.
import { eq, sql } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import {
  appSettings,
  hostMembers,
  hosts,
  skillLevels,
  gameFormats,
  gameModes,
  games,
  tournaments,
} from "@/lib/db/schema"
import { GAME } from "@/lib/game/tennis"
import { resetDatabase } from "@/test/db"
import { createHost, createPlayer, createTournamentFor, seedGame } from "@/test/fixtures"
import { ensureBaseline, officialHostId } from "./baseline"
import { cancelTournament } from "./payments"

describe("the baseline", () => {
  beforeEach(resetDatabase)

  it("adds the settings row, the game and the official host once, however often it runs", async () => {
    const first = await ensureBaseline()
    const again = await ensureBaseline()
    expect(again).toEqual(first)
    expect(await db.select().from(appSettings)).toHaveLength(1)
    expect(await db.select({ id: games.id, slug: games.slug, name: games.name }).from(games)).toEqual([
      { id: first.gameId, ...GAME },
    ])
    const official = await db.select().from(hosts).where(eq(hosts.official, true))
    expect(official).toEqual([expect.objectContaining({ handle: "baseline", name: "Baseline", verified: true })])
    expect(first.officialHostId).toBe(official[0].id)
  })

  it("sets League of Legends up once, and leaves an admin's changes alone", async () => {
    const { gameId } = await ensureBaseline()
    const counts = async () =>
      Promise.all([
        db.$count(gameFormats, eq(gameFormats.gameId, gameId)),
        db.$count(gameModes, eq(gameModes.gameId, gameId)),
        db.$count(skillLevels, eq(skillLevels.gameId, gameId)),
      ])
    expect(await counts()).toEqual([4, 2, 8])
    await db.update(games).set({ minAge: 16 }).where(eq(games.id, gameId))
    await db.delete(gameModes).where(eq(gameModes.name, "Hard"))
    await ensureBaseline()
    expect(await counts()).toEqual([4, 1, 8])
    const [game] = await db.select().from(games)
    expect(game.minAge).toBe(16)
  })

  it("allows only one official host", async () => {
    await ensureBaseline()
    await expect(db.insert(hosts).values({ handle: "second", name: "Second", official: true })).rejects.toThrow()
  })
})

describe("hosts and tournaments", () => {
  beforeEach(resetDatabase)

  it("puts a tournament under the official host unless it's another host's", async () => {
    const game = await seedGame()
    const owner = await createPlayer(game)
    const host = await createHost({ name: "Rift Rookies", owners: [owner] })
    const [official, community] = await Promise.all([
      createTournamentFor(game, { format: "Singles" }),
      createTournamentFor(game, { format: "Singles", host, checkInRequired: true }),
    ])
    expect(official.hostId).toBe(await officialHostId())
    expect(official.checkInRequired).toBe(false)
    expect(community).toMatchObject({ hostId: host.id, checkInRequired: true })
    expect(await db.select().from(hostMembers).where(eq(hostMembers.hostId, host.id))).toEqual([
      expect.objectContaining({ userId: owner.id, role: "owner", acceptedAt: expect.any(Date) }),
    ])
  })

  it("records who canceled a tournament, and refuses a cancellation that doesn't say", async () => {
    const game = await seedGame()
    const admin = await createPlayer(game)
    const [canceled, open] = await Promise.all([
      createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] }),
      createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] }),
    ])
    await cancelTournament(canceled.id, "Server outage", { actorId: admin.id, kind: "admin" }, new Date())
    const [row] = await db.select().from(tournaments).where(eq(tournaments.id, canceled.id))
    expect(row).toMatchObject({ status: "canceled", cancelKind: "admin", canceledBy: admin.id })

    await expect(
      db.execute(sql`update tournaments set status = 'canceled' where id = ${open.id}`)
    ).rejects.toMatchObject({ cause: { constraint: "tournaments_cancel_kind_check" } })
  })
})
