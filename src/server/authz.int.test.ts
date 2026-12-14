// Who may manage which tournament. Every management action is aimed at host
// B's tournament by people who mustn't reach it: they're refused, and none of
// B's rows change. B's members pass by role, admins always. Services refuse
// rows from outside the tournament they were given too, so a missed check
// still can't reach another host's data.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { and, asc, eq, inArray, sql } from "drizzle-orm"
import { beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { z } from "zod"

import type { MatchKey } from "@/engine"
import { db } from "@/lib/db"
import {
  appSettings,
  divisionEvents,
  divisions,
  engineFlags,
  entries,
  entryMembers,
  hostInvites,
  hostMembers,
  hosts,
  matches,
  payments,
  payoutPlaces,
  payouts,
  refunds,
  registrations,
  teams,
  tournaments,
  user,
} from "@/lib/db/schema"
import * as paymentActions from "@/server/actions/admin-payments"
import * as bracketActions from "@/server/actions/brackets"
import * as hostActions from "@/server/actions/hosts"
import * as liveScoreActions from "@/server/actions/live-scores"
import * as payoutActions from "@/server/actions/payouts"
import * as rosterActions from "@/server/actions/roster"
import * as tournamentActions from "@/server/actions/tournaments"
import { actionSpec, type ActionResult, type ActionSpec } from "@/server/action"
import {
  authorizeHost,
  authorizeTournament,
  canCreateHost,
  TOURNAMENT_KEYS,
  type Capability,
  type HostCapability,
  type HostRole,
  type TournamentKey,
} from "@/server/authz"
import { NOT_FOUND } from "@/server/errors"
import { listTournamentRegistrations } from "@/server/queries/admin-registrations"
import { getTournamentCut } from "@/server/queries/payments"
import { getTournamentFormValues } from "@/server/queries/tournaments"
import type { SessionUser } from "@/server/session"
import {
  editDivision,
  moveEntryToDivision,
  publishDivision,
  resolveFlag,
  unpublishDivision,
} from "@/server/services/bracket-admin"
import { generateBrackets } from "@/server/services/brackets"
import { declineManualPayment, markRefundSent, waiveEntryFee } from "@/server/services/manual-payments"
import { cancelTournament, fulfillPayment, refundRegistration, refundUnclaimedSeats } from "@/server/services/payments"
import { markPayoutOwed, markPayoutPaid, settlePayoutReview } from "@/server/services/payouts"
import { previewMatchResult, saveMatchResult } from "@/server/services/results"
import { autoSchedule, setMatchSchedule } from "@/server/services/schedule"
import { managedBy, managedByAdmin } from "@/test/authz"
import { resetDatabase } from "@/test/db"
import {
  createHost,
  createPlayer,
  createTournamentFor,
  divisionsOf,
  registerFree,
  registerPaid,
  seedGame,
  turnOnManualPayments,
  type TestHost,
  type TestPlayer,
  type TestGame,
  type TestTournament,
} from "@/test/fixtures"
import { actAs } from "@/test/session"

const TZ = "America/New_York"

type Action = (input: unknown) => Promise<ActionResult<unknown>>
const ACTIONS = {
  ...bracketActions,
  ...liveScoreActions,
  ...hostActions,
  ...tournamentActions,
  ...payoutActions,
  ...paymentActions,
  ...rosterActions,
} as unknown as Record<string, Action>

/** One of everything a tournament has, by ID, for aiming actions at it. */
type Target = {
  host: string
  tournament: string
  division: string
  revision: number
  match: string
  matchKey: MatchKey
  entry: string
  registration: string
  team: string
  flag: string
  payout: string
  payment: string
  refund: string
  /** Someone who isn't registered (for adding or inviting a player). */
  newPlayer: string
  newPlayerHandle: string
  /** Someone on the host's team (for changing the team). */
  member: string
  /** The tournament's settings, as its form submits them. */
  form: unknown
}

/**
 * Every tournament and host action, with what it should need and a valid
 * input aimed at a target's rows. The inputs have to parse: the check comes
 * right after.
 */
const MATRIX: Record<string, { need: Capability | HostCapability; input: (t: Target) => Record<string, unknown> }> = {
  generateTournamentBrackets: { need: "run", input: (t) => ({ tournamentId: t.tournament }) },
  editBracket: {
    need: "run",
    input: (t) => ({ divisionId: t.division, revision: t.revision, edit: { op: "regenerate" } }),
  },
  moveEntry: { need: "run", input: (t) => ({ entryId: t.entry, divisionId: null }) },
  publishBracket: { need: "run", input: (t) => ({ divisionId: t.division }) },
  unpublishBracket: { need: "run", input: (t) => ({ divisionId: t.division }) },
  dismissFlag: { need: "run", input: (t) => ({ flagId: t.flag }) },
  previewResult: { need: "score", input: (t) => ({ divisionId: t.division, matchKey: t.matchKey, input: null }) },
  saveResult: {
    need: "score",
    input: (t) => ({
      divisionId: t.division,
      matchKey: t.matchKey,
      revision: t.revision,
      input: { winner: t.entry, type: "walkover" },
      confirmInvalidate: [],
    }),
  },
  assignUmpire: { need: "score", input: (t) => ({ matchId: t.match, userId: null }) },
  searchUmpires: { need: "score", input: (t) => ({ matchId: t.match, q: "zz" }) },
  scheduleMatch: {
    need: "run",
    input: (t) => ({ matchId: t.match, scheduledAt: "2031-01-04T10:00", court: "Lobby 1" }),
  },
  autoScheduleDivision: {
    need: "run",
    input: (t) => ({
      divisionId: t.division,
      start: "2031-01-04T10:00",
      minutesPerMatch: 30,
      courts: 2,
      courtLabel: "Lobby",
    }),
  },
  createTournament: { need: "list", input: (t) => ({ hostId: t.host, tournament: t.form }) },
  updateTournament: { need: "run", input: (t) => ({ tournamentId: t.tournament, tournament: t.form }) },
  publishTournament: { need: "list", input: (t) => ({ tournamentId: t.tournament }) },
  unpublishTournament: { need: "run", input: (t) => ({ tournamentId: t.tournament }) },
  cancelTournament: { need: "run", input: (t) => ({ tournamentId: t.tournament, reason: "Servers are down" }) },
  payPayout: { need: "run", input: (t) => ({ payoutId: t.payout, note: "Cash" }) },
  unpayPayout: { need: "run", input: (t) => ({ payoutId: t.payout }) },
  settlePayout: { need: "run", input: (t) => ({ payoutId: t.payout, note: "Sorted out over Discord" }) },
  adminConfirmPayment: { need: "admin", input: (t) => ({ paymentId: t.payment, method: "zelle" }) },
  adminDeclinePayment: { need: "admin", input: (t) => ({ paymentId: t.payment, note: "Nothing came in" }) },
  adminMarkRefundSent: { need: "admin", input: (t) => ({ refundId: t.refund }) },
  adminWaiveFee: { need: "admin", input: (t) => ({ paymentId: t.payment }) },
  adminRefundRegistration: { need: "admin", input: (t) => ({ registrationId: t.registration }) },
  adminRefundUnclaimedSeats: { need: "admin", input: (t) => ({ teamId: t.team }) },
  adminAddRegistration: {
    need: "admin",
    input: (t) => ({ tournamentId: t.tournament, userId: t.newPlayer, source: "comp", amountCents: 0, teamId: null }),
  },
  invitePlayer: { need: "run", input: (t) => ({ tournamentId: t.tournament, handle: t.newPlayerHandle }) },
  uploadTournamentCover: { need: "run", input: (t) => ({ tournamentId: t.tournament, image: anImage() }) },
  removeTournamentCover: { need: "run", input: (t) => ({ tournamentId: t.tournament }) },
  featureTournament: { need: "admin", input: (t) => ({ tournamentId: t.tournament, featured: true }) },
  moveTournament: { need: "admin", input: (t) => ({ tournamentId: t.tournament, hostId: t.host }) },
  updateHostPage: { need: "own", input: (t) => ({ hostId: t.host, page: { name: "Renamed Club", bio: null } }) },
  uploadHostImage: { need: "own", input: (t) => ({ hostId: t.host, kind: "avatar", image: anImage() }) },
  removeHostImage: { need: "own", input: (t) => ({ hostId: t.host, kind: "banner" }) },
  inviteToTeam: { need: "own", input: (t) => ({ hostId: t.host, handle: t.newPlayerHandle, role: "cohost" }) },
  changeTeamMemberRole: { need: "own", input: (t) => ({ hostId: t.host, userId: t.member, role: "scorekeeper" }) },
  removeFromTeam: { need: "own", input: (t) => ({ hostId: t.host, userId: t.member }) },
  leaveTeam: { need: "view", input: (t) => ({ hostId: t.host }) },
}

/** Enough of an upload to pass an action's input check (the access check comes first). */
function anImage() {
  return new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })
}

/** Which of a host's roles may do what (admins may do everything). */
const ROLES_ALLOWED: Record<Capability | HostCapability, HostRole[]> = {
  view: ["owner", "cohost", "scorekeeper"],
  score: ["owner", "cohost", "scorekeeper"],
  run: ["owner", "cohost"],
  list: ["owner", "cohost"],
  own: ["owner"],
  admin: [],
}

const session = (p: TestPlayer, extra: Partial<SessionUser> = {}): SessionUser => ({
  id: p.id,
  name: p.fullName,
  email: p.email,
  emailVerified: true,
  role: "user",
  superAdmin: false,
  image: null,
  ...extra,
})
const signIn = (p: TestPlayer, extra: { role?: "admin"; emailVerified?: boolean } = {}) =>
  actAs({ id: p.id, name: p.fullName, email: p.email, ...extra })

/** The check an action runs before its handler, run on its own. */
function authorize(spec: ActionSpec, who: SessionUser, input: Record<string, unknown>) {
  if (spec.access === "tournament") {
    return authorizeTournament(who, { [spec.key]: input[spec.key] } as unknown as TournamentKey, spec.need)
  }
  if (spec.access === "host") return authorizeHost(who, { hostId: input.hostId as string }, spec.need)
  throw new Error(`A ${spec.access} action isn't checked against a tournament`)
}

/** Everything a tournament (and its host, with its team and other tournaments) is made of, to show nothing changed. */
async function rowsOf(t: { id: string; hostId: string }) {
  const divisionIds = db.select({ id: divisions.id }).from(divisions).where(eq(divisions.tournamentId, t.id))
  const paymentIds = db.select({ id: payments.id }).from(payments).where(eq(payments.tournamentId, t.id))
  return {
    host: await db.select().from(hosts).where(eq(hosts.id, t.hostId)),
    team: await db.select().from(hostMembers).where(eq(hostMembers.hostId, t.hostId)).orderBy(asc(hostMembers.userId)),
    invites: await db.select().from(hostInvites).where(eq(hostInvites.hostId, t.hostId)).orderBy(asc(hostInvites.id)),
    tournaments: await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.hostId, t.hostId))
      .orderBy(asc(tournaments.id)),
    payoutPlaces: await db.select().from(payoutPlaces).where(eq(payoutPlaces.tournamentId, t.id)),
    divisions: await db.select().from(divisions).where(eq(divisions.tournamentId, t.id)).orderBy(asc(divisions.id)),
    matches: await db.select().from(matches).where(inArray(matches.divisionId, divisionIds)).orderBy(asc(matches.id)),
    entries: await db.select().from(entries).where(eq(entries.tournamentId, t.id)).orderBy(asc(entries.id)),
    registrations: await db
      .select()
      .from(registrations)
      .where(eq(registrations.tournamentId, t.id))
      .orderBy(asc(registrations.id)),
    teams: await db.select().from(teams).where(eq(teams.tournamentId, t.id)).orderBy(asc(teams.id)),
    payments: await db.select().from(payments).where(eq(payments.tournamentId, t.id)).orderBy(asc(payments.id)),
    refunds: await db.select().from(refunds).where(inArray(refunds.paymentId, paymentIds)).orderBy(asc(refunds.id)),
    payouts: await db.select().from(payouts).where(eq(payouts.tournamentId, t.id)).orderBy(asc(payouts.id)),
    flags: await db.select().from(engineFlags).where(eq(engineFlags.tournamentId, t.id)).orderBy(asc(engineFlags.id)),
    events: await db
      .select()
      .from(divisionEvents)
      .where(eq(divisionEvents.tournamentId, t.id))
      .orderBy(asc(divisionEvents.id)),
  }
}

/** A tournament with draft brackets and one of every row, for host `host` (with `members` on its team). */
async function stock(
  game: TestGame,
  host: TestHost,
  players: TestPlayer[],
  newPlayer: TestPlayer,
  members: TestPlayer[] = []
) {
  const t = await createTournamentFor(game, { format: "Singles", host, payoutPlaces: [50, 20] })
  const regIds = []
  for (const player of players) regIds.push(await registerFree(t, player))
  await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
  const [division] = await divisionsOf(t.id)
  const [match] = await db.select().from(matches).where(eq(matches.divisionId, division.id)).limit(1)
  const [entry] = await db.select().from(entries).where(eq(entries.divisionId, division.id)).limit(1)
  const [team] = await db
    .insert(teams)
    .values({
      tournamentId: t.id,
      name: `Team ${t.slug}`,
      captainUserId: players[0].id,
      inviteCode: crypto.randomUUID(),
    })
    .returning()
  const [flag] = await db
    .insert(engineFlags)
    .values({ tournamentId: t.id, entryId: entry.id, code: "test", message: "Needs a look" })
    .returning()
  const [payout] = await db
    .insert(payouts)
    .values({
      tournamentId: t.id,
      divisionId: division.id,
      entryId: entry.id,
      placeFrom: 1,
      placeTo: 1,
      amountCents: 5000,
    })
    .returning()
  const [payment] = await db.select().from(payments).where(eq(payments.tournamentId, t.id)).limit(1)
  const [refund] = await db.insert(refunds).values({ paymentId: payment.id, amountCents: 500 }).returning()
  const formValues = (await getTournamentFormValues(await managedByAdmin(t.id), TZ))!.values
  const target: Target = {
    host: host.id,
    tournament: t.id,
    division: division.id,
    revision: division.revision,
    match: match.id,
    matchKey: match.key as MatchKey,
    entry: entry.id,
    registration: regIds[0],
    team: team.id,
    flag: flag.id,
    payout: payout.id,
    payment: payment.id,
    refund: refund.id,
    newPlayer: newPlayer.id,
    newPlayerHandle: newPlayer.handle,
    member: members[0]?.id ?? newPlayer.id,
    form: formValues,
  }
  return { t, target }
}

/** Sets a host's standing, leaving its updatedAt alone (the tests compare the row before and after). */
async function setHostStatus(host: { id: string }, status: "active" | "paused" | "suspended") {
  await db
    .update(hosts)
    .set({ status, updatedAt: sql`${hosts.updatedAt}` })
    .where(eq(hosts.id, host.id))
}

describe("every tournament and host action", () => {
  let people: Record<
    "admin" | "aOwner" | "aCohost" | "bOwner" | "bCohost" | "bScorekeeper" | "bInvited" | "outsider",
    TestPlayer
  >
  let b: Target
  let bTournament: TestTournament

  beforeAll(async () => {
    await resetDatabase()
    const game = await seedGame()
    const make = (name: string) => createPlayer(game, { name })
    people = {
      admin: await make("Ada Admin"),
      aOwner: await make("Avery Owner"),
      aCohost: await make("Alex Cohost"),
      bOwner: await make("Blair Owner"),
      bCohost: await make("Bo Cohost"),
      bScorekeeper: await make("Bee Scorekeeper"),
      bInvited: await make("Brook Invited"),
      outsider: await make("Olly Outsider"),
    }
    await db.update(user).set({ role: "admin" }).where(eq(user.id, people.admin.id))
    await createHost({ name: "Alpha Club", owners: [people.aOwner], cohosts: [people.aCohost], verified: true })
    const hostB = await createHost({
      name: "Bravo Club",
      owners: [people.bOwner],
      cohosts: [people.bCohost],
      scorekeepers: [people.bScorekeeper],
      invited: [people.bInvited],
      verified: true,
    })
    const entrants = [await make("Cam"), await make("Dee"), await make("Eli"), await make("Fay")]
    const stocked = await stock(game, hostB, entrants, people.outsider, [people.bCohost])
    b = stocked.target
    bTournament = stocked.t
  })
  beforeEach(() => actAs(null))

  for (const [name, { need, input }] of Object.entries(MATRIX)) {
    it(`${name}: needs "${need}", refuses everyone else without touching the host's rows`, async () => {
      const action = ACTIONS[name]
      const spec = actionSpec(action)!
      expect(spec, `${name} is declared through tournamentAction or hostAction`).toMatchObject({ need })
      const before = await rowsOf(bTournament)

      // Other hosts' teams, strangers and invitees who haven't accepted: as if it didn't exist.
      for (const who of [people.aOwner, people.aCohost, people.outsider, people.bInvited]) {
        signIn(who)
        expect(await action(input(b)), `${name} as ${who.fullName}`).toEqual({ ok: false, error: NOT_FOUND })
      }
      // B's own members whose role doesn't allow it are told so.
      const roles: [TestPlayer, HostRole][] = [
        [people.bOwner, "owner"],
        [people.bCohost, "cohost"],
        [people.bScorekeeper, "scorekeeper"],
      ]
      for (const [who, role] of roles) {
        if (ROLES_ALLOWED[need].includes(role)) continue
        signIn(who)
        expect(await action(input(b)), `${name} as B's ${role}`).toMatchObject({ ok: false })
      }
      // A suspended host's team can't do anything.
      await setHostStatus({ id: b.host }, "suspended")
      try {
        signIn(people.bOwner)
        expect(await action(input(b)), `${name} as a suspended host's owner`).toMatchObject({
          ok: false,
          error: expect.stringContaining("suspended"),
        })
      } finally {
        await setHostStatus({ id: b.host }, "active")
      }
      expect(await rowsOf(bTournament)).toEqual(before)

      // And who gets through (the check alone, so nothing runs): B's members by role, and admins.
      for (const [who, role] of roles) {
        const check = authorize(spec, session(who), input(b))
        if (ROLES_ALLOWED[need].includes(role)) await expect(check, `${role}`).resolves.toMatchObject({ access: role })
        else await expect(check, `${role}`).rejects.toThrow()
      }
      await expect(authorize(spec, session(people.admin, { role: "admin" }), input(b))).resolves.toMatchObject({
        access: "admin",
      })
    })
  }

  it("says the same thing about a tournament that doesn't exist as about one that isn't yours", async () => {
    signIn(people.outsider)
    const missing = {
      ...b,
      tournament: crypto.randomUUID(),
      division: crypto.randomUUID(),
      payout: crypto.randomUUID(),
    }
    for (const name of ["updateTournament", "editBracket", "payPayout"]) {
      expect(await ACTIONS[name](MATRIX[name].input(missing))).toEqual({ ok: false, error: NOT_FOUND })
      expect(await ACTIONS[name](MATRIX[name].input(b))).toEqual({ ok: false, error: NOT_FOUND })
    }
  })

  it("asks members to confirm their email first, whether or not the tournament exists", async () => {
    signIn(people.bOwner, { emailVerified: false })
    const confirm = { ok: false, error: expect.stringContaining("confirm your email") }
    expect(await ACTIONS.cancelTournament({ tournamentId: b.tournament })).toMatchObject(confirm)
    expect(await ACTIONS.cancelTournament({ tournamentId: crypto.randomUUID() })).toMatchObject(confirm)
  })
})

describe("every action is declared with who may call it", () => {
  // Server actions that skip the wrappers, and why.
  const UNWRAPPED = new Set([
    // The test checkout: refuses to run unless payments are mocked outside production.
    "mock-checkout.ts:mockPay",
    "mock-checkout.ts:mockCancel",
  ])

  it("makes every action with a wrapper, and every tournament or host action is in the matrix above", async () => {
    const dir = path.resolve("src/server/actions")
    const managed: string[] = []
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.includes(".test."))) {
      const actions = (await import(path.join(dir, file))) as Record<string, unknown>
      for (const [name, action] of Object.entries(actions)) {
        const spec = actionSpec(action)
        if (!spec) {
          expect(UNWRAPPED, `${file}: ${name} isn't made with a wrapper from src/server/action.ts`).toContain(
            `${file}:${name}`
          )
          continue
        }
        if (spec.access === "tournament" || spec.access === "host") managed.push(name)
        if (spec.access === "admin" || spec.access === "superadmin") {
          // The platform's own admin actions never take a tournament's rows: those are tournamentActions.
          const shape = (spec.schema as z.ZodObject).shape ?? {}
          const keys = Object.keys(shape).filter((key) => (TOURNAMENT_KEYS as readonly string[]).includes(key))
          expect(keys, `${file}: ${name} takes ${keys.join(", ")}`).toEqual([])
        }
      }
    }
    expect(managed.sort()).toEqual(Object.keys(MATRIX).sort())
  })

  it("only lets the access check make checked tournaments and hosts", () => {
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(file)
        else if (/\.tsx?$/.test(entry.name) && file !== path.resolve("src/server/authz.ts")) {
          if (/as (unknown as )?Managed(Tournament|Host)\b/.test(readFileSync(file, "utf8"))) offenders.push(file)
        }
      }
    }
    walk(path.resolve("src"))
    expect(offenders).toEqual([])
  })
})

describe("roles and standing", () => {
  let game: TestGame
  beforeEach(async () => {
    await resetDatabase()
    game = await seedGame()
  })

  async function hostWithEvent(options: Parameters<typeof createHost>[0] = {}) {
    const owner = await createPlayer(game, { name: "Olive Owner" })
    const cohost = await createPlayer(game, { name: "Cole Cohost" })
    const scorekeeper = await createPlayer(game, { name: "Sky Keeper" })
    const host = await createHost({
      owners: [owner],
      cohosts: [cohost],
      scorekeepers: [scorekeeper],
      verified: true,
      ...options,
    })
    const t = await createTournamentFor(game, { format: "Singles", host, payoutPlaces: [] })
    for (let i = 0; i < 4; i++) await registerFree(t, await createPlayer(game))
    return { owner, cohost, scorekeeper, host, t }
  }

  it("lets a scorekeeper enter results and nothing else", async () => {
    const { owner, scorekeeper, t } = await hostWithEvent()
    signIn(owner)
    expect((await ACTIONS.generateTournamentBrackets({ tournamentId: t.id })).ok).toBe(true)
    const [division] = await divisionsOf(t.id)
    expect((await ACTIONS.publishBracket({ divisionId: division.id })).ok).toBe(true)

    signIn(scorekeeper)
    const [published] = await divisionsOf(t.id)
    const [match] = await db
      .select()
      .from(matches)
      .where(and(eq(matches.divisionId, division.id), eq(matches.status, "ready")))
      .limit(1)
    const result = await ACTIONS.saveResult({
      divisionId: division.id,
      matchKey: match.key,
      revision: published.revision,
      input: { winner: match.entryAId, type: "walkover" },
      confirmInvalidate: [],
    })
    expect(result.ok).toBe(true)
    expect(
      await ACTIONS.editBracket({
        divisionId: division.id,
        revision: published.revision + 1,
        edit: { op: "regenerate" },
      })
    ).toEqual({ ok: false, error: "Scorekeepers can only enter and correct results." })
    expect(await ACTIONS.cancelTournament({ tournamentId: t.id })).toEqual({
      ok: false,
      error: "Scorekeepers can only enter and correct results.",
    })
  })

  it("lets only the umpire, the match's players (with no umpire) and the organizers keep a live score", async () => {
    const { owner, scorekeeper, t } = await hostWithEvent()
    signIn(owner)
    expect((await ACTIONS.generateTournamentBrackets({ tournamentId: t.id })).ok).toBe(true)
    const [division] = await divisionsOf(t.id)
    expect((await ACTIONS.publishBracket({ divisionId: division.id })).ok).toBe(true)
    const [match] = await db
      .select()
      .from(matches)
      .where(and(eq(matches.divisionId, division.id), eq(matches.status, "ready")))
      .limit(1)
    const [player] = await db.select().from(entryMembers).where(eq(entryMembers.entryId, match.entryAId!))
    const asPlayer = () => actAs({ id: player.userId, name: "Match Player", email: "match.player@test.local" })
    const stranger = await createPlayer(game, { name: "Stan Stranger" })
    const start = () => ACTIONS.startScoring({ matchId: match.id, firstServer: "a" })

    signIn(stranger)
    expect(await start()).toEqual({ ok: false, error: "Only this match's umpire can keep its score." })
    expect((await ACTIONS.assignUmpire({ matchId: match.id, userId: stranger.id })).ok).toBe(false)

    // With no umpire, a player in the match can score it.
    asPlayer()
    expect((await start()).ok).toBe(true)

    // Once there's an umpire, only they (and the organizers) can.
    signIn(scorekeeper)
    expect((await ACTIONS.assignUmpire({ matchId: match.id, userId: stranger.id })).ok).toBe(true)
    asPlayer()
    expect((await ACTIONS.scorePoint({ matchId: match.id, point: "a", pointsPlayed: 0 })).ok).toBe(false)
    signIn(stranger)
    expect((await ACTIONS.scorePoint({ matchId: match.id, point: "a", pointsPlayed: 0 })).ok).toBe(true)
    signIn(scorekeeper)
    expect((await ACTIONS.scorePoint({ matchId: match.id, point: "b", pointsPlayed: 1 })).ok).toBe(true)
  })

  it("keeps changes to the host itself with its owners", async () => {
    const { owner, cohost, scorekeeper, host } = await hostWithEvent()
    const ref = { hostId: host.id }
    await expect(authorizeHost(session(owner), ref, "own")).resolves.toMatchObject({ access: "owner" })
    for (const who of [cohost, scorekeeper]) {
      await expect(authorizeHost(session(who), ref, "own")).rejects.toThrow("Only the host's owners can do that.")
    }
    // By handle (workspace URLs) too, whatever its case.
    await expect(authorizeHost(session(owner), { handle: host.handle.toUpperCase() }, "own")).resolves.toMatchObject({
      id: host.id,
    })
    const admin = await createPlayer(game)
    await expect(authorizeHost(session(admin, { role: "admin" }), ref, "own")).resolves.toMatchObject({
      access: "admin",
    })
  })

  it("lets only verified hosts create and publish while hosting is closed, and anyone once it's open", async () => {
    const verified = await hostWithEvent()
    const unverified = await hostWithEvent({ verified: false })
    const form = (await getTournamentFormValues(await managedByAdmin(verified.t.id), TZ))!.values
    const draft = { ...form, name: "Next Week's Ladder" }

    signIn(verified.cohost)
    const created = await ACTIONS.createTournament({ hostId: verified.host.id, tournament: draft })
    expect(created.ok).toBe(true)
    const [row] = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, (created as { data: { id: string } }).data.id))
    expect(row).toMatchObject({ hostId: verified.host.id, status: "draft", createdBy: verified.cohost.id })
    expect((await ACTIONS.publishTournament({ tournamentId: row.id })).ok).toBe(true)

    signIn(unverified.owner)
    const closed = { ok: false, error: "Only verified hosts can create and publish tournaments right now." }
    expect(await ACTIONS.createTournament({ hostId: unverified.host.id, tournament: draft })).toEqual(closed)
    await db.update(tournaments).set({ status: "draft", publishedAt: null }).where(eq(tournaments.id, unverified.t.id))
    expect(await ACTIONS.publishTournament({ tournamentId: unverified.t.id })).toEqual(closed)
    // Running what it already has is fine.
    expect((await ACTIONS.updateTournament({ tournamentId: unverified.t.id, tournament: form })).ok).toBe(true)

    const player = await createPlayer(game)
    expect(await canCreateHost(session(player))).toBe(false)
    expect(await canCreateHost(session(player, { role: "admin" }))).toBe(true)

    await db.update(appSettings).set({ hostingOpen: true })
    expect((await ACTIONS.createTournament({ hostId: unverified.host.id, tournament: draft })).ok).toBe(true)
    expect((await ACTIONS.publishTournament({ tournamentId: unverified.t.id })).ok).toBe(true)
    expect(await canCreateHost(session(player))).toBe(true)
    expect(await canCreateHost(session(player, { emailVerified: false }))).toBe(false)
  })

  it("lets a paused host run what it has, but not create or publish", async () => {
    const { owner, host, t } = await hostWithEvent({ status: "paused" })
    signIn(owner)
    const form = (await getTournamentFormValues(await managedByAdmin(t.id), TZ))!.values
    const paused = expect.stringContaining("is paused until Baseline reviews its strikes")
    expect(await ACTIONS.createTournament({ hostId: host.id, tournament: form })).toMatchObject({ error: paused })
    expect((await ACTIONS.generateTournamentBrackets({ tournamentId: t.id })).ok).toBe(true)
    expect((await ACTIONS.cancelTournament({ tournamentId: t.id, reason: "Not enough players" })).ok).toBe(true)
  })

  it("records a host's own cancellation as the host's, and an admin's as Baseline's", async () => {
    const { owner, t } = await hostWithEvent()
    const other = await createTournamentFor(game, { format: "Singles", host: (await hostWithEvent()).host })
    signIn(owner)
    expect((await ACTIONS.cancelTournament({ tournamentId: t.id, reason: "Servers are down" })).ok).toBe(true)
    const admin = await createPlayer(game)
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    signIn(admin, { role: "admin" })
    expect((await ACTIONS.cancelTournament({ tournamentId: other.id })).ok).toBe(true)

    const rows = await db
      .select()
      .from(tournaments)
      .where(inArray(tournaments.id, [t.id, other.id]))
    expect(rows.find((r) => r.id === t.id)).toMatchObject({ cancelKind: "host", canceledBy: owner.id })
    expect(rows.find((r) => r.id === other.id)).toMatchObject({ cancelKind: "admin", canceledBy: admin.id })
  })

  it("lets community hosts charge an entry fee, with prizes from the fees", async () => {
    const { cohost, host, t } = await hostWithEvent()
    const form = (await getTournamentFormValues(await managedByAdmin(t.id), TZ))!.values
    signIn(cohost)
    const paid = { ...form, entryFee: 10 }
    const created = await ACTIONS.createTournament({ hostId: host.id, tournament: paid })
    expect(created.ok).toBe(true)
    const percent = { ...paid, payoutKind: "percent", payoutPlaces: [{ value: 75 }], prizeCapMultiple: 50 }
    const id = (created as { data: { id: string } }).data.id
    expect((await ACTIONS.updateTournament({ tournamentId: id, tournament: percent })).ok).toBe(true)
  })

  it("splits what a community host's fees leave after prizes, for the host and for admins", async () => {
    await turnOnManualPayments()
    const { owner, host } = await hostWithEvent()
    const t = await createTournamentFor(game, {
      format: "Singles",
      host,
      fee: 10,
      payoutKind: "percent",
      payoutPlaces: [50],
    })
    for (let i = 0; i < 10; i++) await registerPaid(t, await createPlayer(game))
    const asHost = await getTournamentCut(await managedBy(session(owner), t.id))
    expect(asHost).toMatchObject({ feesCents: 10_000, prizesCents: 5_000, hostCents: 2_500, baselineCents: 2_500 })
    const asAdmin = await getTournamentCut(await managedByAdmin(t.id))
    expect(asAdmin).toMatchObject({ hostCents: 2_500, baselineCents: 2_500, settled: false })
    // Baseline's own tournaments have no host to share with.
    const own = await createTournamentFor(game, {
      format: "Singles",
      fee: 10,
      payoutKind: "percent",
      payoutPlaces: [50],
    })
    expect(await getTournamentCut(await managedByAdmin(own.id))).toBeNull()
  })

  it("shows hosts their players' names but not their emails", async () => {
    const { owner, t } = await hostWithEvent()
    const asHost = await listTournamentRegistrations(await managedBy(session(owner), t.id))
    expect(asHost).toHaveLength(4)
    expect(asHost.every((r) => r.email === null && r.name)).toBe(true)
    const asAdmin = await listTournamentRegistrations(await managedByAdmin(t.id))
    expect(asAdmin.every((r) => r.email?.endsWith("@test.baseline.local"))).toBe(true)
  })

  it("ignores members of Baseline's own host: admins run it", async () => {
    const official = await createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] })
    const stray = await createPlayer(game)
    const [host] = await db.select().from(hosts).where(eq(hosts.official, true))
    // A membership nobody should ever add: it still grants nothing.
    await db.insert(hostMembers).values({ hostId: host.id, userId: stray.id, role: "owner", acceptedAt: new Date() })
    await expect(authorizeTournament(session(stray), { tournamentId: official.id }, "run")).rejects.toThrow(NOT_FOUND)
  })
})

describe("rows from two hosts' tournaments", () => {
  let admin: TestPlayer
  let a: Target
  let b: Target
  let tournamentA: TestTournament
  let tournamentB: TestTournament

  beforeAll(async () => {
    await resetDatabase()
    const game = await seedGame()
    admin = await createPlayer(game, { name: "Ada Admin" })
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    const hostA = await createHost({ name: "Alpha Club", owners: [await createPlayer(game)], verified: true })
    const hostB = await createHost({ name: "Bravo Club", owners: [await createPlayer(game)], verified: true })
    const field = async () => [
      await createPlayer(game),
      await createPlayer(game),
      await createPlayer(game),
      await createPlayer(game),
    ]
    const newcomer = await createPlayer(game)
    ;({ target: a, t: tournamentA } = await stock(game, hostA, await field(), newcomer))
    ;({ target: b, t: tournamentB } = await stock(game, hostB, await field(), newcomer))
  })

  it("won't mix them even for an admin, and leaves both as they were", async () => {
    const before = { a: await rowsOf(tournamentA), b: await rowsOf(tournamentB) }
    signIn(admin, { role: "admin" })
    expect(await ACTIONS.moveEntry({ entryId: a.entry, divisionId: b.division })).toEqual({
      ok: false,
      error: "That bracket no longer exists.",
    })
    expect(
      await ACTIONS.editBracket({ divisionId: a.division, revision: a.revision, edit: { op: "add", entry: b.entry } })
    ).toMatchObject({ ok: false })
    expect(
      await ACTIONS.adminAddRegistration({
        tournamentId: a.tournament,
        userId: b.newPlayer,
        source: "comp",
        amountCents: 0,
        teamId: b.team,
      })
    ).toEqual({ ok: false, error: "That team isn't in this tournament." })
    expect({ a: await rowsOf(tournamentA), b: await rowsOf(tournamentB) }).toEqual(before)
  })

  // What each service does when handed a row from outside the tournament it was given.
  const SCOPED: Record<string, (a: Target, b: Target, actorId: string) => Promise<unknown>> = {
    editDivision: (a, b, actor) => editDivision(a.tournament, b.division, { op: "regenerate" }, b.revision, actor),
    moveEntryToDivision: (a, b, actor) => moveEntryToDivision(a.tournament, b.entry, null, actor),
    publishDivision: (a, b, actor) => publishDivision(a.tournament, b.division, actor, new Date()),
    unpublishDivision: (a, b, actor) => unpublishDivision(a.tournament, b.division, actor),
    resolveFlag: (a, b, actor) => resolveFlag(a.tournament, b.flag, actor),
    previewMatchResult: (a, b) => previewMatchResult(a.tournament, b.division, b.matchKey, null),
    saveMatchResult: (a, b, actor) =>
      saveMatchResult({
        tournamentId: a.tournament,
        divisionId: b.division,
        matchKey: b.matchKey,
        input: { winner: b.entry, type: "walkover" },
        expectedRevision: b.revision,
        confirmInvalidate: [],
        actorId: actor,
        now: new Date(),
      }),
    setMatchSchedule: (a, b) => setMatchSchedule(a.tournament, b.match, new Date(), "Lobby 9"),
    autoSchedule: (a, b) =>
      autoSchedule(a.tournament, b.division, {
        startLocal: "2031-01-04T10:00",
        minutesPerMatch: 30,
        courts: 2,
        courtLabel: "Lobby",
        timeZone: TZ,
      }),
    markPayoutPaid: (a, b, actor) => markPayoutPaid(a.tournament, b.payout, null, actor, new Date()),
    markPayoutOwed: (a, b) => markPayoutOwed(a.tournament, b.payout),
    settlePayoutReview: (a, b, actor) => settlePayoutReview(a.tournament, b.payout, "Settled", actor, new Date()),
    refundRegistration: (a, b, actor) =>
      refundRegistration(a.tournament, b.registration, { reason: null, actorId: actor }),
    refundUnclaimedSeats: (a, b, actor) => refundUnclaimedSeats(a.tournament, b.team, { reason: null, actorId: actor }),
    declineManualPayment: (a, b, actor) =>
      declineManualPayment(a.tournament, b.payment, { actorId: actor, note: null }, new Date()),
    waiveEntryFee: (a, b, actor) => waiveEntryFee(a.tournament, b.payment, actor, new Date()),
    markRefundSent: (a, b) => markRefundSent(a.tournament, b.refund),
    fulfillPayment: async (a, b, actor) => {
      const outcome = await fulfillPayment(b.payment, null, new Date(), undefined, {
        tournamentId: a.tournament,
        actorId: actor,
        method: "zelle",
      })
      if (outcome.kind !== "unknown_payment") throw new Error(`confirmed another tournament's payment: ${outcome.kind}`)
      throw new Error("Payment not found")
    },
  }

  for (const [name, call] of Object.entries(SCOPED)) {
    it(`${name} refuses another tournament's rows`, async () => {
      const before = await rowsOf(tournamentB)
      await expect(call(a, b, admin.id)).rejects.toThrow()
      expect(await rowsOf(tournamentB)).toEqual(before)
    })
  }

  it("cancels only the tournament it was given", async () => {
    const before = await rowsOf(tournamentB)
    await cancelTournament(a.tournament, null, { actorId: admin.id, kind: "admin" }, new Date())
    expect(await rowsOf(tournamentB)).toEqual(before)
  })
})

describe("publishing a bracket", () => {
  beforeEach(resetDatabase)

  it("is refused once the tournament is canceled, so no bracket goes live in it", async () => {
    const game = await seedGame()
    const admin = await createPlayer(game)
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    const t = await createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] })
    for (let i = 0; i < 4; i++) await registerFree(t, await createPlayer(game))
    await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
    const [division] = await divisionsOf(t.id)
    await cancelTournament(t.id, "Servers went down", { actorId: admin.id, kind: "admin" }, new Date())

    signIn(admin, { role: "admin" })
    expect(await ACTIONS.publishBracket({ divisionId: division.id })).toEqual({
      ok: false,
      error: "This tournament was canceled.",
    })
    const [after] = await divisionsOf(t.id)
    expect(after.status).toBe("draft")
    const [row] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    expect(row.status).toBe("canceled")
  })

  it("waits for a cancellation in progress, then refuses", async () => {
    const game = await seedGame()
    const admin = await createPlayer(game)
    const t = await createTournamentFor(game, { format: "Singles", fee: 0, payoutPlaces: [] })
    for (let i = 0; i < 4; i++) await registerFree(t, await createPlayer(game))
    await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
    const [division] = await divisionsOf(t.id)

    // A cancellation that has locked the tournament and hasn't committed yet.
    let commit!: () => void
    const committing = new Promise<void>((resolve) => (commit = resolve))
    let locked!: () => void
    const isLocked = new Promise<void>((resolve) => (locked = resolve))
    const canceling = db.transaction(async (tx) => {
      await tx.select().from(tournaments).where(eq(tournaments.id, t.id)).for("update")
      await tx
        .update(tournaments)
        .set({ status: "canceled", canceledAt: new Date(), cancelKind: "admin", canceledBy: admin.id })
        .where(eq(tournaments.id, t.id))
      locked()
      await committing
    })
    await isLocked
    const publishing = publishDivision(t.id, division.id, admin.id, new Date())
    // Give the publish time to reach the lock before the cancellation commits.
    await new Promise((resolve) => setTimeout(resolve, 150))
    commit()
    await canceling
    await expect(publishing).rejects.toThrow("This tournament was canceled.")
    const [after] = await divisionsOf(t.id)
    expect(after.status).toBe("draft")
  })
})
