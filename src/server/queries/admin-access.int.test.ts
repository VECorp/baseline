// Admin-only data refuses everyone but admins, whatever page asks for it. A
// layout's check doesn't stop its pages from rendering, so the queries are the
// real line of defense (see requireAdmin in src/server/session.ts). A
// tournament's own data takes a tournament the page checked first
// (requireManagedTournament): see src/server/authz.int.test.ts for who passes.
import { randomUUID } from "node:crypto"

import { eq } from "drizzle-orm"
import { beforeAll, beforeEach, describe, expect, it } from "vitest"

import { db } from "@/lib/db"
import { tournaments } from "@/lib/db/schema"
import { requireManagedTournament } from "@/server/authz"

import { resetDatabase } from "@/test/db"
import { createPlayer, createTournamentFor, seedGame } from "@/test/fixtures"
import { actAs, actAsAdmin, type TestUser } from "@/test/session"
import { getAdminOverview, getAdminTodos } from "./admin"
import {
  countHostsToReview,
  getHostForAdmin,
  listHostsForAdmin,
  listPausedHosts,
  searchHostsToMoveTo,
} from "./admin-hosts"
import {
  listPaymentsForAdmin,
  listTeamsWithUnclaimedSeats,
  listTournamentRegistrations,
  searchPlayersForAdmin,
} from "./admin-registrations"
import { getHostingSettings, getPaymentSettings } from "./admin-settings"
import { getUserForAdmin, listUsersForAdmin } from "./admin-users"
import {
  getBracketAttention,
  getDivisionMoney,
  getManagedBrackets,
  getTournamentBrackets,
  listBracketActivity,
  listLateConfirmedPlayers,
} from "./brackets"
import { getGameFormValues } from "./game"
import { getTournamentMoney } from "./payments"
import { getTournamentPayouts } from "./payouts"
import { countOpenReports, listReportsForAdmin } from "./reports"
import { countInvitesToday, listTournamentInvites } from "./hosts"
import {
  getManagedJoinDetails,
  getManagedTournament,
  getPublicTournamentById,
  getTournamentFormValues,
  listTournamentsForAdmin,
} from "./tournaments"

const TZ = "America/New_York"

let ids: { tournament: string; user: string }

const ADMIN_QUERIES: Record<string, () => Promise<unknown>> = {
  getAdminOverview: () => getAdminOverview(),
  getAdminTodos: () => getAdminTodos(),
  listUsersForAdmin: () => listUsersForAdmin({ q: "", filter: "all", page: 1 }),
  getUserForAdmin: () => getUserForAdmin(ids.user),
  listPaymentsForAdmin: () => listPaymentsForAdmin({ q: "", filter: "all", page: 1 }),
  searchPlayersForAdmin: () => searchPlayersForAdmin("a"),
  getGameFormValues: () => getGameFormValues(),
  listTournamentsForAdmin: () => listTournamentsForAdmin("all"),
  listHostsForAdmin: () => listHostsForAdmin({ q: "", filter: "all", page: 1 }),
  getHostForAdmin: () => getHostForAdmin("baseline"),
  countHostsToReview: () => countHostsToReview(),
  listPausedHosts: () => listPausedHosts(),
  searchHostsToMoveTo: () => searchHostsToMoveTo(""),
  listReportsForAdmin: () => listReportsForAdmin({ filter: "all", page: 1 }),
  countOpenReports: () => countOpenReports(),
  getPaymentSettings: () => getPaymentSettings(),
  getHostingSettings: () => getHostingSettings(),
}

/** Every query for a tournament's own admin pages: they only take a tournament the page checked. */
const TOURNAMENT_QUERIES = {
  getManagedTournament: (t) => getManagedTournament(t),
  getTournamentFormValues: (t) => getTournamentFormValues(t, TZ),
  listTournamentRegistrations: (t) => listTournamentRegistrations(t),
  listTeamsWithUnclaimedSeats: (t) => listTeamsWithUnclaimedSeats(t),
  getManagedBrackets: (t) => getManagedBrackets(t),
  getBracketAttention: (t) => getBracketAttention(t),
  listLateConfirmedPlayers: (t) => listLateConfirmedPlayers(t),
  listBracketActivity: (t) => listBracketActivity(t),
  getDivisionMoney: (t) => getDivisionMoney(t),
  getTournamentMoney: (t) => getTournamentMoney(t),
  getTournamentPayouts: (t) => getTournamentPayouts(t),
  getManagedJoinDetails: (t) => getManagedJoinDetails(t),
  listTournamentInvites: (t) => listTournamentInvites(t),
  countInvitesToday: (t) => countInvitesToday(t),
} satisfies Record<string, (t: Awaited<ReturnType<typeof requireManagedTournament>>) => Promise<unknown>>

const PLAYER: TestUser = { id: randomUUID(), name: "Regular Player", email: "player@test.baseline.local" }

async function expectRefused(query: () => Promise<unknown>) {
  // notFound() throws an error whose digest marks it as a 404.
  await expect(query()).rejects.toMatchObject({ digest: expect.stringContaining("404") })
}

describe("admin-only queries", () => {
  beforeAll(async () => {
    await resetDatabase()
    const game = await seedGame()
    const player = await createPlayer(game)
    const tournament = await createTournamentFor(game, { format: "Singles" })
    ids = { tournament: tournament.id, user: player.id }
  })
  beforeEach(() => actAs(null))

  for (const [name, query] of Object.entries(ADMIN_QUERIES)) {
    it(`${name} refuses signed-out visitors, regular players and banned admins, and serves admins`, async () => {
      await expectRefused(query)

      actAs(PLAYER)
      await expectRefused(query)

      actAs({ ...PLAYER, role: "admin", banned: true })
      await expectRefused(query)

      actAsAdmin()
      await expect(query()).resolves.toBeDefined()
    })
  }

  it("lets a tournament's admin pages through to admins only, and its queries serve the checked tournament", async () => {
    const page = () => requireManagedTournament(ids.tournament, "admin")
    await expectRefused(page)

    actAs(PLAYER)
    await expectRefused(page)

    actAs({ ...PLAYER, role: "admin", banned: true })
    await expectRefused(page)

    actAsAdmin()
    const checked = await page()
    expect(checked).toMatchObject({ id: ids.tournament, access: "admin" })
    for (const [name, query] of Object.entries(TOURNAMENT_QUERIES)) {
      await expect(query(checked), name).resolves.toBeDefined()
    }
    // A malformed ID in the URL is a 404 too, not an error.
    await expect(requireManagedTournament("not-a-uuid", "admin")).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    })
  })

  it("serves a published tournament to players by id, but never a draft", async () => {
    actAs(PLAYER)
    await expect(getPublicTournamentById(ids.tournament)).resolves.toMatchObject({ id: ids.tournament })
    await db.update(tournaments).set({ status: "draft" }).where(eq(tournaments.id, ids.tournament))
    await expect(getPublicTournamentById(ids.tournament)).resolves.toBeNull()
    await db.update(tournaments).set({ status: "published" }).where(eq(tournaments.id, ids.tournament))
  })

  it("still serves published brackets to everyone", async () => {
    await expect(getTournamentBrackets(ids.tournament)).resolves.toEqual([])
  })
})
