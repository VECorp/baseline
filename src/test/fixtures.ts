// Test data built through the real services, so fixtures match what the app creates.
import { randomUUID } from "node:crypto"

import { and, asc, eq } from "drizzle-orm"

import { resolve, type MatchKey, type Score } from "@/engine"
import { db } from "@/lib/db"
import {
  appSettings,
  divisions,
  hostMembers,
  hosts,
  playerProfiles,
  playerGames,
  skillLevels,
  gameFormats,
  gameModeFormats,
  gameModes,
  games,
  tournamentReports,
  tournaments,
  user,
} from "@/lib/db/schema"
import type { ReportReason } from "@/lib/hosts/reports"
import { utcToLocalInput } from "@/lib/time"
import { loadBracketState } from "@/server/services/bracket-store"
import { ensureBaseline } from "@/server/services/baseline"
import { addOfflineRegistration } from "@/server/services/payments"
import { profileSnapshotFor } from "@/server/services/registration"
import { saveMatchResult } from "@/server/services/results"
import { createTournament } from "@/server/services/tournaments"

const TZ = "America/New_York"
const DAY = 24 * 60 * 60 * 1000

/** Tennis (every test database has it) with its ratings, formats and court surfaces. */
export async function seedGame() {
  const { gameId } = await ensureBaseline()
  const [game] = await db.select().from(games).where(eq(games.id, gameId))
  const levels = await db
    .select()
    .from(skillLevels)
    .where(eq(skillLevels.gameId, gameId))
    .orderBy(asc(skillLevels.rank))
  return { ...game, levels }
}

export type TestGame = Awaited<ReturnType<typeof seedGame>>

let counter = 0

/**
 * A player with a finished profile: rating `skill` (0 = NTRP 2.5), playing since `debutYear`; approved by an admin
 * unless `approved` is false (a new player still waiting).
 */
export async function createPlayer(
  game: TestGame,
  {
    name,
    skill = 1,
    debutYear = 2018,
    birthDate = "1995-05-05",
    approved = true,
  }: { name?: string; skill?: number; debutYear?: number; birthDate?: string; approved?: boolean } = {}
) {
  counter++
  const fullName = name ?? `Player ${counter}`
  const id = `test_${randomUUID()}`
  const email = `p${counter}.${id.slice(-6)}@test.baseline.local`
  const handle = `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${counter}`
  await db.insert(user).values({ id, name: fullName, email, emailVerified: true })
  await db.insert(playerProfiles).values({
    userId: id,
    handle,
    fullName,
    birthDate,
    completedAt: new Date(),
    approvedAt: approved ? new Date() : null,
  })
  await db.insert(playerGames).values({
    userId: id,
    gameId: game.id,
    backhand: "Two-handed",
    debutYear,
    skillLevelId: game.levels[Math.min(skill, game.levels.length - 1)].id,
  })
  return { id, email, fullName, handle }
}

export type TestPlayer = Awaited<ReturnType<typeof createPlayer>>

/**
 * A published tournament starting in a week (registration closes the day
 * before). Baseline's cost $10 unless `fee` says otherwise; other hosts' are
 * free unless `fee` says otherwise. It's played in the format's
 * first court surface unless `mode` names one.
 */
export async function createTournamentFor(
  game: TestGame,
  {
    format,
    mode,
    maxEntries = 16,
    fee,
    payoutKind = "fixed",
    payoutPlaces = [100, 50],
    prizeCap = null,
    thirdPlaceMatch = false,
    host,
    startsAt,
    checkInRequired = false,
  }: {
    format: string
    /** The court surface's name (default: the format's first active mode). */
    mode?: string
    maxEntries?: number
    fee?: number
    payoutKind?: "fixed" | "percent"
    payoutPlaces?: number[]
    /** Percent prizes: the most one player can win, as a multiple of the entry fee. */
    prizeCap?: number | null
    thirdPlaceMatch?: boolean
    /** Who runs it (default: Baseline's official host). */
    host?: TestHost
    /** Default: a week from now. Registration closes a day before. */
    startsAt?: Date
    /** The host must check in around the start (community hosts' tournaments). */
    checkInRequired?: boolean
  }
) {
  const [fmt] = await db
    .select()
    .from(gameFormats)
    .where(and(eq(gameFormats.gameId, game.id), eq(gameFormats.name, format)))
  const [gameMode] = await db
    .select({ id: gameModes.id })
    .from(gameModes)
    .innerJoin(gameModeFormats, eq(gameModeFormats.modeId, gameModes.id))
    .where(
      and(
        eq(gameModes.gameId, game.id),
        eq(gameModeFormats.formatId, fmt.id),
        mode ? eq(gameModes.name, mode) : eq(gameModes.active, true)
      )
    )
    .orderBy(asc(gameModes.sortOrder))
    .limit(1)
  const start = startsAt ?? new Date(Date.now() + 7 * DAY)
  const created = await db.transaction((tx) =>
    createTournament(
      tx,
      {
        name: `Test ${game.name} ${counter++}`,
        formatId: fmt.id,
        modeId: gameMode?.id ?? null,
        description: null,
        startsAt: utcToLocalInput(start, TZ),
        registrationDeadline: utcToLocalInput(new Date(start.getTime() - DAY), TZ),
        venueDetails: "Test courts 1 and 2, check in 15 minutes before",
        streamUrl: null,
        maxEntries,
        entryFee: fee ?? (host ? 0 : 10),
        payoutKind,
        prizeCapMultiple: prizeCap,
        prizeNote: null,
        payoutPlaces: payoutPlaces.map((value) => ({ value })),
        thirdPlaceMatch,
        drawMode: "strict",
        tier: "open",
        scoring: "bo3_mtb",
      },
      null,
      TZ,
      { hostId: host?.id }
    )
  )
  await db
    .update(tournaments)
    .set({ status: "published", publishedAt: new Date(), checkInRequired })
    .where(eq(tournaments.id, created.id))
  const [t] = await db.select().from(tournaments).where(eq(tournaments.id, created.id))
  return t
}

export type TestTournament = Awaited<ReturnType<typeof createTournamentFor>>

let hostCounter = 0

/**
 * A community host, with members by role (accepted unless listed in `invited`).
 * Pass `status` to make it paused or suspended, `verified` for the badge.
 */
export async function createHost({
  name,
  owners = [],
  cohosts = [],
  scorekeepers = [],
  invited = [],
  status = "active",
  verified = false,
}: {
  name?: string
  owners?: TestPlayer[]
  cohosts?: TestPlayer[]
  scorekeepers?: TestPlayer[]
  /** Members who haven't accepted yet (they're added as co-hosts). */
  invited?: TestPlayer[]
  status?: "active" | "paused" | "suspended"
  verified?: boolean
} = {}) {
  hostCounter++
  const hostName = name ?? `Test Host ${hostCounter}`
  const [host] = await db
    .insert(hosts)
    .values({
      handle: `${hostName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${hostCounter}`,
      name: hostName,
      status,
      verified,
      statusChangedAt: status === "active" ? null : new Date(),
    })
    .returning()
  const members = [
    ...owners.map((player) => ({ player, role: "owner" as const, accepted: true })),
    ...cohosts.map((player) => ({ player, role: "cohost" as const, accepted: true })),
    ...scorekeepers.map((player) => ({ player, role: "scorekeeper" as const, accepted: true })),
    ...invited.map((player) => ({ player, role: "cohost" as const, accepted: false })),
  ]
  if (members.length) {
    await db.insert(hostMembers).values(
      members.map(({ player, role, accepted }) => ({
        hostId: host.id,
        userId: player.id,
        role,
        acceptedAt: accepted ? new Date() : null,
      }))
    )
  }
  return host
}

export type TestHost = Awaited<ReturnType<typeof createHost>>

/** A player's report about a tournament they played in, waiting for an admin. */
export async function createReport(
  t: { id: string },
  reporter: TestPlayer,
  { reason = "prize_not_delivered", details = null }: { reason?: ReportReason; details?: string | null } = {}
) {
  const [report] = await db
    .insert(tournamentReports)
    .values({ tournamentId: t.id, reporterId: reporter.id, reason, details })
    .returning()
  return report
}

/** Turns on paying entry fees by Zelle and/or PayPal, as under Admin > Settings. */
export async function turnOnManualPayments({
  zelle = true,
  paypal = true,
}: { zelle?: boolean; paypal?: boolean } = {}) {
  await db
    .update(appSettings)
    .set({
      zelleEnabled: zelle,
      zelleRecipient: zelle ? "pay@baseline.test" : null,
      zelleName: zelle ? "Baseline Test" : null,
      paypalEnabled: paypal,
      paypalHandle: paypal ? "baselinetest" : null,
    })
    .where(eq(appSettings.id, 1))
}

/** A confirmed cash registration (the quickest way to fill a field). */
export async function registerPaid(t: TestTournament, player: TestPlayer) {
  return db.transaction(async (tx) =>
    addOfflineRegistration(
      tx,
      {
        tournamentId: t.id,
        userId: player.id,
        source: "offline",
        amountCents: t.entryFeeCents,
        note: null,
        teamId: null,
      },
      await profileSnapshotFor(tx, player.id),
      new Date()
    )
  )
}

/** A confirmed free registration, as an admin adds a player who plays free. */
export async function registerFree(t: TestTournament, player: TestPlayer) {
  return db.transaction(async (tx) =>
    addOfflineRegistration(
      tx,
      { tournamentId: t.id, userId: player.id, source: "comp", amountCents: 0, note: null, teamId: null },
      await profileSnapshotFor(tx, player.id),
      new Date()
    )
  )
}

export async function divisionsOf(tournamentId: string) {
  return db.select().from(divisions).where(eq(divisions.tournamentId, tournamentId)).orderBy(asc(divisions.sortOrder))
}

/** A 2-0 series for the winner (`winner` is the winning side's index). */
const sweep = (winner: 0 | 1): Score => (winner === 0 ? { mode: "series", a: 2, b: 0 } : { mode: "series", a: 0, b: 2 })

/**
 * Plays every ready match in a division (or `limit` of them) in bracket order,
 * with the first listed side winning unless `pick` says otherwise. Every series
 * is won 2-0 unless `score` says otherwise.
 */
export async function playDivision(
  divisionId: string,
  {
    limit = Infinity,
    pick = () => 0,
    score = sweep,
  }: {
    limit?: number
    pick?: (key: MatchKey, sides: [string, string]) => 0 | 1
    score?: (winner: 0 | 1) => Score
  } = {}
) {
  for (let played = 0; played < limit; played++) {
    const { division, state } = await loadBracketState(db, divisionId)
    const next = resolve(state)
      .matches.filter((m) => m.status === "ready")
      .sort((a, b) => a.round - b.round || a.position - b.position)[0]
    if (!next) return
    const sides = next.sides as [string, string]
    const winner = pick(next.key, sides)
    await saveMatchResult({
      tournamentId: division.tournamentId,
      divisionId,
      matchKey: next.key,
      input: { winner: sides[winner], type: "played", score: score(winner) },
      expectedRevision: division.revision,
      confirmInvalidate: [],
      actorId: null,
      now: new Date(),
    })
  }
}
