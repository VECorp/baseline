// Every tournament is online: its join details are shown only to players who
// are in. And the people who run a host's tournaments hear when a bracket is drafted.
import { render } from "@react-email/components"
import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { db } from "@/lib/db"
import { hostMembers, notifications, registrations, tournaments, user } from "@/lib/db/schema"
import { sendEmailSafely } from "@/lib/email/send"
import { tournamentInputSchema, type TournamentFormInput } from "@/lib/tournaments/input"
import { createTournament, updateTournament } from "@/server/actions/tournaments"
import { getJoinDetails } from "@/server/queries/my-registrations"
import { getTournamentBySlug, getTournamentFormValues } from "@/server/queries/tournaments"
import { managedByAdmin } from "@/test/authz"
import { resetDatabase } from "@/test/db"
import {
  createHost,
  createPlayer,
  createTournamentFor,
  registerFree,
  seedGame,
  type TestHost,
  type TestPlayer,
  type TestGame,
} from "@/test/fixtures"
import { actAs } from "@/test/session"
import { generateBrackets } from "./brackets"
import { notifyHostBracketsDrafted } from "./notifications"
import { sendConfirmation } from "./payments"

const TZ = "America/New_York"
const DISCORD = "Join https://discord.gg/rift-runners and say hi in #lobby."
const signIn = (p: TestPlayer) => actAs({ id: p.id, name: p.fullName, email: p.email })

let game: TestGame
let owner: TestPlayer
let host: TestHost
beforeEach(async () => {
  await resetDatabase()
  game = await seedGame()
  owner = await createPlayer(game, { name: "Olive Owner" })
  host = await createHost({ name: "Rift Runners", owners: [owner], verified: true })
  vi.mocked(sendEmailSafely).mockClear()
})

/** The form for a new tournament, as the host's own tournament form would submit it. */
async function onlineForm(): Promise<TournamentFormInput> {
  const t = await createTournamentFor(game, { format: "Singles", mode: "Hard", host })
  const { values } = (await getTournamentFormValues(await managedByAdmin(t.id), TZ))!
  return { ...values, name: "Online ARAM Night", venueDetails: DISCORD }
}

describe("online tournaments", () => {
  it("need join details", () => {
    const parse = (extra: Partial<TournamentFormInput>) =>
      tournamentInputSchema.safeParse({
        name: "Rift Night",
        formatId: crypto.randomUUID(),
        modeId: "",
        startsAt: "2031-01-04T18:00",
        registrationDeadline: "2031-01-03T20:00",
        venueDetails: "",
        maxEntries: 8,
        entryFee: 0,
        payoutKind: "fixed",
        payoutPlaces: [],
        thirdPlaceMatch: false,
        drawMode: "tiered",
        ...extra,
      })
    const issues = (r: ReturnType<typeof parse>) => (r.success ? [] : r.error.issues.map((i) => i.path.join(".")))
    expect(issues(parse({}))).toEqual(["venueDetails"])
    expect(issues(parse({ venueDetails: "   " }))).toEqual(["venueDetails"])
    expect(parse({ venueDetails: DISCORD }).success).toBe(true)
  })

  it("are stored with their join details, which the host can change", async () => {
    signIn(owner)
    const created = await createTournament({ hostId: host.id, tournament: await onlineForm() })
    expect(created.ok).toBe(true)
    const id = (created as { data: { id: string } }).data.id
    const [row] = await db.select().from(tournaments).where(eq(tournaments.id, id))
    expect(row.venueDetails).toBe(DISCORD)

    const { values } = (await getTournamentFormValues(await managedByAdmin(id), TZ))!
    expect(values.venueDetails).toBe(DISCORD)
    const moved = "Lobby moved: https://discord.gg/rift-runners-2"
    expect((await updateTournament({ tournamentId: id, tournament: { ...values, venueDetails: moved } })).ok).toBe(
      true
    )
    const [after] = await db.select().from(tournaments).where(eq(tournaments.id, id))
    expect(after.venueDetails).toBe(moved)
  })

  it("can't lose their join details, even by hand", async () => {
    const t = await createTournamentFor(game, { format: "Singles", mode: "Hard", host })
    await expect(
      db
        .update(tournaments)
        .set({ venueDetails: null as unknown as string })
        .where(eq(tournaments.id, t.id))
    ).rejects.toThrow()
  })

  it("show join details only to players who are in, and send them with the confirmation", async () => {
    signIn(owner)
    const created = await createTournament({ hostId: host.id, tournament: await onlineForm() })
    const id = (created as { data: { id: string } }).data.id
    await db.update(tournaments).set({ status: "published", publishedAt: new Date() }).where(eq(tournaments.id, id))
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, id))
    const [inPlayer, outsider] = [await createPlayer(game), await createPlayer(game)]

    expect(await getJoinDetails(inPlayer.id, id)).toBeNull()
    const registrationId = await registerFree(t, inPlayer)
    expect(await getJoinDetails(inPlayer.id, id)).toBe(DISCORD)
    expect(await getJoinDetails(outsider.id, id)).toBeNull()
    // Never part of what the public tournament page gets.
    expect(JSON.stringify(await getTournamentBySlug(t.slug))).not.toContain("discord.gg")

    await sendConfirmation(registrationId)
    const email = vi
      .mocked(sendEmailSafely)
      .mock.calls.map(([message]) => message)
      .find((m) => m.to === inPlayer.email)
    const text = await render(email!.react, { plainText: true })
    expect(text).toContain("How to join")
    expect(text).toContain("https://discord.gg/rift-runners")

    await db.update(registrations).set({ status: "refunded" }).where(eq(registrations.id, registrationId))
    expect(await getJoinDetails(inPlayer.id, id)).toBeNull()
  })
})

describe("drafted brackets", () => {
  it("are announced to the host's owners and co-hosts, and to admins for Baseline's own", async () => {
    const cohost = await createPlayer(game)
    const [scorekeeper, invited] = [await createPlayer(game), await createPlayer(game)]
    await db.insert(hostMembers).values([
      { hostId: host.id, userId: cohost.id, role: "cohost", acceptedAt: new Date() },
      { hostId: host.id, userId: scorekeeper.id, role: "scorekeeper", acceptedAt: new Date() },
      { hostId: host.id, userId: invited.id, role: "owner", acceptedAt: null },
    ])
    const admin = await createPlayer(game)
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))

    const theirs = await createTournamentFor(game, { format: "Singles", mode: "Hard", host })
    const ours = await createTournamentFor(game, { format: "Singles", mode: "Hard" })
    for (const t of [theirs, ours]) {
      for (let i = 0; i < 4; i++) await registerFree(t, await createPlayer(game))
      const summary = await generateBrackets(t.id, { actorId: null, auto: true }, new Date())
      await notifyHostBracketsDrafted(t.id, summary)
    }

    const told = await db.select().from(notifications).where(eq(notifications.kind, "host"))
    const to = (t: { id: string }) =>
      told
        .filter((n) => n.href?.includes(t.id))
        .map((n) => n.userId)
        .sort()
    expect(to(theirs)).toEqual([owner.id, cohost.id].sort())
    expect(to(ours)).toEqual([admin.id])
    expect(told.find((n) => n.href?.includes(theirs.id))?.href).toBe(
      `/manage/${host.handle}/tournaments/${theirs.id}/bracket`
    )
    expect(told.find((n) => n.href?.includes(ours.id))?.href).toBe(`/manage/baseline/tournaments/${ours.id}/bracket`)
  })
})
