// Find a partner: players list themselves by ZIP code, search nearby players,
// and ask to play; contact details are shared only once someone says yes.
import { beforeEach, describe, expect, it } from "vitest"

import type { ListingValues, SearchFilters } from "@/lib/partners/options"
import { createPlayer, seedGame } from "@/test/fixtures"
import { resetDatabase } from "@/test/db"
import { getMyRequests } from "@/server/queries/partners"
import { answerPlayRequest, cancelPlayRequest, findPartners, saveListing, sendPlayRequest } from "./partners"

const listing = (zip: string, extra: Partial<ListingValues> = {}): ListingValues => ({
  zip,
  travelMiles: 10,
  slots: ["weekend_morning"],
  playTypes: ["singles", "hitting"],
  note: null,
  active: true,
  ...extra,
})
const filters = (extra: Partial<SearchFilters> = {}): SearchFilters => ({ miles: 25, ...extra })
// Beverly Hills.
const ORIGIN = { lat: 34.101, lng: -118.415 }
const now = () => new Date("2026-12-14T12:00:00Z")

describe("find a partner", () => {
  beforeEach(resetDatabase)

  it("finds listed players nearby, closest first, with the filters applied", async () => {
    const game = await seedGame()
    const near = await createPlayer(game, { name: "Near", birthDate: "1990-01-01", skill: 2 })
    const farther = await createPlayer(game, { name: "Farther", birthDate: "1960-01-01", skill: 4 })
    const faraway = await createPlayer(game, { name: "Faraway" })
    const hidden = await createPlayer(game, { name: "Hidden" })
    const pending = await createPlayer(game, { name: "Pending", approved: false })
    await saveListing(near.id, listing("90210"))
    await saveListing(farther.id, listing("90401", { playTypes: ["doubles"], slots: ["weekday_evening"] }))
    await saveListing(faraway.id, listing("10001"))
    await saveListing(hidden.id, listing("90210", { active: false }))
    await expect(saveListing(pending.id, listing("90210"))).rejects.toThrow(/approved/)
    await expect(saveListing(near.id, listing("00000"))).rejects.toThrow(/ZIP/)

    const all = await findPartners({ origin: ORIGIN, filters: filters(), excludeUserId: null, now: now() })
    expect(all.map((p) => p.fullName)).toEqual(["Near", "Farther"])
    expect(all[1].miles).toBeGreaterThan(5)

    const search = (f: Partial<SearchFilters>) =>
      findPartners({ origin: ORIGIN, filters: filters(f), excludeUserId: null, now: now() }).then((r) =>
        r.map((p) => p.fullName)
      )
    expect(await search({ miles: 5 })).toEqual(["Near"])
    expect(await search({ minAge: 50 })).toEqual(["Farther"])
    expect(await search({ maxAge: 40 })).toEqual(["Near"])
    expect(await search({ play: "doubles" })).toEqual(["Farther"])
    expect(await search({ slot: "weekend_morning" })).toEqual(["Near"])
    const [low, , , high] = game.levels.map((l) => l.label)
    expect(await search({ minLevel: high })).toEqual(["Farther"])
    expect(await search({ maxLevel: low })).toEqual([])
    // Nobody sees themselves.
    expect(
      (await findPartners({ origin: ORIGIN, filters: filters(), excludeUserId: near.id, now: now() })).map(
        (p) => p.fullName
      )
    ).toEqual(["Farther"])
  })

  it("shares contact details only once a request is accepted", async () => {
    const game = await seedGame()
    const [asker, listed] = [await createPlayer(game), await createPlayer(game)]
    await expect(
      sendPlayRequest({ fromUserId: asker.id, toUserId: listed.id, when: null, message: null, now: now() })
    ).rejects.toThrow(/aren't looking/)
    await saveListing(listed.id, listing("90210"))
    await sendPlayRequest({ fromUserId: asker.id, toUserId: listed.id, when: "Sat 9am", message: "Hi!", now: now() })
    await expect(
      sendPlayRequest({ fromUserId: asker.id, toUserId: listed.id, when: null, message: null, now: now() })
    ).rejects.toThrow(/already asked them/)

    const [waiting] = await getMyRequests(asker.id)
    expect(waiting).toMatchObject({ direction: "out", status: "requested", other: { email: null, phone: null } })
    const [incoming] = await getMyRequests(listed.id)
    expect(incoming).toMatchObject({ direction: "in", when: "Sat 9am", message: "Hi!" })
    // Only the person asked can answer.
    await expect(
      answerPlayRequest({ id: incoming.id, userId: asker.id, answer: "accepted", now: now() })
    ).rejects.toThrow(/already answered/)

    await answerPlayRequest({ id: incoming.id, userId: listed.id, answer: "accepted", now: now() })
    const [accepted] = await getMyRequests(asker.id)
    expect(accepted.status).toBe("accepted")
    expect(accepted.other.email).toBe(listed.email)
    const [theirSide] = await getMyRequests(listed.id)
    expect(theirSide.other.email).toBe(asker.email)

    // A new request can follow an answered one, and can be taken back.
    await sendPlayRequest({ fromUserId: asker.id, toUserId: listed.id, when: null, message: null, now: now() })
    const open = (await getMyRequests(asker.id)).find((r) => r.status === "requested")!
    await cancelPlayRequest({ id: open.id, userId: asker.id, now: now() })
    expect((await getMyRequests(listed.id)).filter((r) => r.status === "requested")).toHaveLength(0)
  })
})
