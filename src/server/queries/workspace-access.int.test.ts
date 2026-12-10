// The host workspace (/manage/{handle}) is for the host's team and admins:
// everyone else gets a 404, before anything about the host is read. Its
// queries only take a host or tournament the page checked first.
import { eq } from "drizzle-orm"
import { beforeAll, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { hostMembers, hosts, user } from "@/lib/db/schema"
import { canOnHost, canOnTournament, requireHostTournament, requireManagedHost } from "@/server/authz"
import { resetDatabase } from "@/test/db"
import {
  createHost,
  createPlayer,
  createTournamentFor,
  seedGame,
  type TestHost,
  type TestPlayer,
  type TestTournament,
} from "@/test/fixtures"
import { actAs } from "@/test/session"
import { getHostProfile, getHostStats, hasHostWork, listHostTeam, listMyHosts, listMyTeamInvites } from "./hosts"
import { listHostTournaments } from "./tournaments"

const signIn = (p: TestPlayer, extra: { role?: "admin" } = {}) =>
  actAs({ id: p.id, name: p.fullName, email: p.email, ...extra })
const is404 = { digest: expect.stringContaining("404") }

let people: Record<"owner" | "scorekeeper" | "invited" | "outsider" | "admin", TestPlayer>
let host: TestHost
let other: TestHost
let t: TestTournament

beforeAll(async () => {
  await resetDatabase()
  const game = await seedGame()
  people = {
    owner: await createPlayer(game, { name: "Olive Owner" }),
    scorekeeper: await createPlayer(game, { name: "Sky Keeper" }),
    invited: await createPlayer(game, { name: "Ivy Invited" }),
    outsider: await createPlayer(game, { name: "Olly Outsider" }),
    admin: await createPlayer(game, { name: "Ada Admin" }),
  }
  await db.update(user).set({ role: "admin" }).where(eq(user.id, people.admin.id))
  host = await createHost({
    name: "Rift Rivals",
    owners: [people.owner],
    scorekeepers: [people.scorekeeper],
    invited: [people.invited],
    verified: true,
  })
  other = await createHost({ name: "Baron Pit", owners: [people.outsider], verified: true })
  t = await createTournamentFor(game, { format: "Doubles", host })
})
beforeEach(() => actAs(null))

describe("the host workspace", () => {
  it("opens for the host's team and admins, and is a 404 for everyone else", async () => {
    const page = () => requireManagedHost(host.handle, "view")
    await expect(page()).rejects.toMatchObject(is404)
    for (const who of [people.outsider, people.invited]) {
      signIn(who)
      await expect(page(), who.fullName).rejects.toMatchObject(is404)
    }
    signIn(people.scorekeeper)
    await expect(page()).resolves.toMatchObject({ id: host.id, access: "scorekeeper" })
    // Owners' pages stay with owners.
    await expect(requireManagedHost(host.handle, "own")).rejects.toMatchObject(is404)
    signIn(people.admin, { role: "admin" })
    await expect(page()).resolves.toMatchObject({ id: host.id, access: "admin" })
    await expect(requireManagedHost("no-such-host", "view")).rejects.toMatchObject(is404)
  })

  it("keeps Baseline's own workspace for admins, whoever is listed on it", async () => {
    const [official] = await db.select().from(hosts).where(eq(hosts.official, true))
    await db
      .insert(hostMembers)
      .values({ hostId: official.id, userId: people.owner.id, role: "owner", acceptedAt: new Date() })
    try {
      signIn(people.owner)
      await expect(requireManagedHost(official.handle, "view")).rejects.toMatchObject(is404)
      expect((await listMyHosts(people.owner.id)).map((h) => h.id)).toEqual([host.id])
    } finally {
      await db.delete(hostMembers).where(eq(hostMembers.hostId, official.id))
    }
  })

  it("sends a tournament under the wrong host's URL to the right one, and outsiders to a 404", async () => {
    signIn(people.owner)
    await expect(requireHostTournament(host.handle, t.id, "run", "bracket")).resolves.toMatchObject({ id: t.id })
    await expect(requireHostTournament(other.handle, t.id, "run", "bracket")).rejects.toMatchObject({
      digest: expect.stringContaining(`/manage/${host.handle}/tournaments/${t.id}/bracket`),
    })
    signIn(people.outsider)
    await expect(requireHostTournament(other.handle, t.id, "run")).rejects.toMatchObject(is404)
  })

  it("tells pages what the viewer may do, without a 404", async () => {
    signIn(people.scorekeeper)
    expect(await canOnHost(host.handle, "view")).toBe(true)
    expect(await canOnHost(host.handle, "list")).toBe(false)
    expect(await canOnTournament(t.id, "score")).toBe(true)
    expect(await canOnTournament(t.id, "run")).toBe(false)
    signIn(people.outsider)
    expect(await canOnTournament(t.id, "score")).toBe(false)
  })

  it("serves the checked host's page, team, numbers and tournaments", async () => {
    signIn(people.owner)
    const managed = await requireManagedHost(host.handle, "view")
    await expect(getHostProfile(managed)).resolves.toMatchObject({ name: "Rift Rivals", official: false })
    const team = await listHostTeam(managed)
    expect(team.map((m) => [m.name, m.role, m.acceptedAt !== null])).toEqual([
      ["Olive Owner", "owner", true],
      ["Sky Keeper", "scorekeeper", true],
      ["Ivy Invited", "cohost", false],
    ])
    // Teams see each other's cards, not their emails.
    expect(JSON.stringify(team)).not.toContain("@test.baseline.local")
    await expect(getHostStats(managed)).resolves.toMatchObject({ upcoming: 1, team: 2 })
    expect((await listHostTournaments(managed, "upcoming")).map((r) => r.id)).toEqual([t.id])
  })

  it("lists a player's hosts and the invites waiting for them", async () => {
    expect((await listMyHosts(people.invited.id)).length).toBe(0)
    expect(await listMyTeamInvites(people.invited.id)).toEqual([
      expect.objectContaining({ host: expect.objectContaining({ id: host.id }), role: "cohost" }),
    ])
    expect(await hasHostWork(people.invited.id)).toBe(true)
    expect(await hasHostWork(people.admin.id)).toBe(false)
  })
})
