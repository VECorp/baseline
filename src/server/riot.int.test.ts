// Riot's API: a player's real Solo/Duo rank, record and top champions (against the fake Riot in
// src/test/fake-riot.ts). Their Riot rank sets their Baseline rank unless an admin set it, and Riot
// being down never stops anyone saving their profile.
import { eq } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { db } from "@/lib/db"
import { playerGames, riotProfiles } from "@/lib/db/schema"
import { saveGameProfile } from "@/server/actions/profile"
import { getGameProfiles } from "@/server/queries/profile"
import { refreshRiotProfileIfStale, syncRiotProfile, syncStaleRiotProfiles } from "@/server/services/riot"
import { RiotUnavailable } from "@/server/riot/client"
import { resetDatabase } from "@/test/db"
import { fakeRiotFetch } from "@/test/fake-riot"
import { createPlayer, seedGame, type TestGame, type TestPlayer } from "@/test/fixtures"
import { actAs } from "@/test/session"

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>()
  return { ...actual, riotEnabled: true, env: { ...actual.env, RIOT_API_KEY: "test-key" } }
})

const fetchMock = vi.fn(fakeRiotFetch)
const riotDown = (status = 503) => fetchMock.mockImplementation(async () => new Response("", { status }))

const rankOf = async (p: TestPlayer) => {
  const [row] = await db.select().from(playerGames).where(eq(playerGames.userId, p.id))
  return row
}

describe("Riot", () => {
  let game: TestGame
  beforeEach(async () => {
    await resetDatabase()
    game = await seedGame()
    fetchMock.mockImplementation(fakeRiotFetch)
    vi.stubGlobal("fetch", fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  const label = (id: string) => game.levels.find((l) => l.id === id)?.label

  it("brings in a player's Solo/Duo rank, record and top champions, and ranks them by it", async () => {
    const player = await createPlayer(game, { riotId: "RankedDiamond#NA1", skill: 1 })
    expect(await syncRiotProfile(player.id)).toBe("synced")

    const profile = (await getGameProfiles([player.id])).get(player.id)!
    expect(profile.riot).toEqual({
      platform: "na1",
      solo: { tier: "DIAMOND", division: "II", lp: 42, wins: 30, losses: 20 },
      champions: [
        { id: 103, key: "Ahri", name: "Ahri", points: 512_300, level: 40 },
        { id: 238, key: "Zed", name: "Zed", points: 98_000, level: 12 },
        { id: 99, key: "Lux", name: "Lux", points: 41_500, level: 7 },
      ],
      ddragonVersion: "15.1.1",
    })
    expect(profile.skillLabel).toBe("Diamond")
  })

  it("keeps an admin's rank and the player's pick when they're unranked, and finds their server", async () => {
    const locked = await createPlayer(game, { riotId: "RankedChallenger#NA1", skill: 2 })
    await db.update(playerGames).set({ skillSetByAdmin: true }).where(eq(playerGames.userId, locked.id))
    const unranked = await createPlayer(game, { riotId: "Faker#KR1", skill: 3 })
    const before = [await rankOf(locked), await rankOf(unranked)]

    await syncRiotProfile(locked.id)
    await syncRiotProfile(unranked.id)

    expect([(await rankOf(locked)).skillLevelId, (await rankOf(unranked)).skillLevelId]).toEqual(
      before.map((r) => r.skillLevelId)
    )
    const profiles = await getGameProfiles([locked.id, unranked.id])
    expect(profiles.get(locked.id)!.riot!.solo!.tier).toBe("CHALLENGER")
    expect(profiles.get(unranked.id)!.riot).toMatchObject({ platform: "kr", solo: null })
  })

  it("shows nothing from Riot for a Riot ID it doesn't know, or one it fetched before they changed it", async () => {
    const player = await createPlayer(game, { riotId: "NobodyHere#NA1" })
    expect(await syncRiotProfile(player.id)).toBe("not_found")
    expect((await getGameProfiles([player.id])).get(player.id)!.riot).toBeNull()

    await db.update(playerGames).set({ riotId: "RankedGold#NA1" }).where(eq(playerGames.userId, player.id))
    expect((await getGameProfiles([player.id])).get(player.id)!.riot).toBeNull()
    await syncRiotProfile(player.id)
    expect((await getGameProfiles([player.id])).get(player.id)!.riot!.solo!.tier).toBe("GOLD")
  })

  it("checks a Riot ID when it's saved, and saves anyway when Riot can't answer", async () => {
    const player = await createPlayer(game, { riotId: null })
    actAs({ id: player.id, name: player.fullName, email: player.email })
    const details = { skillLevelId: game.levels[2].id, position: "Mid", debutYear: 2016 }

    expect(await saveGameProfile({ ...details, riotId: "Nobody#NA1" })).toMatchObject({
      ok: false,
      fieldErrors: { riotId: [expect.stringMatching(/Riot doesn't know that Riot ID/)] },
    })
    expect(await saveGameProfile({ ...details, riotId: "RankedEmerald#NA1" })).toMatchObject({ ok: true })
    const saved = await rankOf(player)
    expect([saved.riotId, label(saved.skillLevelId)]).toEqual(["RankedEmerald#NA1", "Emerald"])

    riotDown()
    expect(await saveGameProfile({ ...details, riotId: "Anyone#NA1" })).toMatchObject({ ok: true })
    expect((await rankOf(player)).riotId).toBe("Anyone#NA1")
  })

  it("refreshes stale players a few at a time, and stops when Riot says to slow down", async () => {
    const players = [
      await createPlayer(game, { riotId: "RankedSilver#NA1" }),
      await createPlayer(game, { riotId: "RankedGold#NA1" }),
    ]
    expect(await syncStaleRiotProfiles(new Date(), 1)).toBe(1)
    expect(await syncStaleRiotProfiles(new Date(), 10)).toBe(1)
    expect(await syncStaleRiotProfiles(new Date(), 10)).toBe(0)

    // Six hours on, they're due again, but Riot is rate limiting: nothing is lost.
    const later = new Date(Date.now() + 7 * 3_600_000)
    riotDown(429)
    expect(await syncStaleRiotProfiles(later, 10)).toBe(0)
    fetchMock.mockImplementation(fakeRiotFetch)
    expect(await syncStaleRiotProfiles(later, 10)).toBe(2)
    await expect(syncRiotProfile(players[0].id, later)).resolves.toBe("synced")
    expect(await db.select().from(riotProfiles)).toHaveLength(2)
  })

  it("never lets a page view fail because Riot is down", async () => {
    const player = await createPlayer(game, { riotId: "RankedGold#NA1" })
    riotDown()
    await expect(syncRiotProfile(player.id)).rejects.toBeInstanceOf(RiotUnavailable)
    await expect(refreshRiotProfileIfStale(player.id)).resolves.toBeUndefined()
  })
})
