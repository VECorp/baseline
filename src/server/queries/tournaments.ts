import "server-only"

import type { TierKey } from "@/lib/rating/tiers"
import { and, asc, count, desc, eq, gte, inArray, isNotNull, sql, type SQL } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import {
  entries,
  hosts,
  payoutPlaces,
  placements,
  playerProfiles,
  registrations,
  gameFormats,
  gameModeFormats,
  gameModes,
  games,
  teams,
  type TournamentRules,
  tournaments,
} from "@/lib/db/schema"
import { utcToLocalInput } from "@/lib/time"
import type { TournamentFormInput } from "@/lib/tournaments/input"
import { registrationState, type Occupancy, type RegistrationState } from "@/lib/tournaments/registration-state"
import type { ManagedHost, ManagedTournament } from "@/server/authz"
import { getGameId } from "@/server/queries/game"
import { activeRegistration, getOccupancy } from "@/server/services/tournaments"
import { requireAdmin } from "@/server/session"

/** The game's formats and modes for the tournament form, retired ones too (a tournament may still use one). */
export type GameOptions = {
  name: string
  formats: { id: string; name: string; teamSize: number; active: boolean }[]
  /** Court surfaces, each with the formats it's played in. */
  modes: { id: string; name: string; description: string | null; active: boolean; formatIds: string[] }[]
}

export async function getGameOptions(): Promise<GameOptions> {
  await io()
  const gameId = await getGameId()
  const [[game], formats, modes, modeFormats] = await Promise.all([
    db.select({ name: games.name }).from(games).where(eq(games.id, gameId)),
    db
      .select({
        id: gameFormats.id,
        name: gameFormats.name,
        teamSize: gameFormats.teamSize,
        active: gameFormats.active,
      })
      .from(gameFormats)
      .where(eq(gameFormats.gameId, gameId))
      .orderBy(asc(gameFormats.sortOrder)),
    db
      .select({
        id: gameModes.id,
        name: gameModes.name,
        description: gameModes.description,
        active: gameModes.active,
      })
      .from(gameModes)
      .where(eq(gameModes.gameId, gameId))
      .orderBy(asc(gameModes.sortOrder)),
    db
      .select({ modeId: gameModeFormats.modeId, formatId: gameModeFormats.formatId })
      .from(gameModeFormats)
      .innerJoin(gameModes, eq(gameModes.id, gameModeFormats.modeId))
      .where(eq(gameModes.gameId, gameId)),
  ])
  return {
    name: game.name,
    formats,
    modes: modes.map((m) => ({
      ...m,
      // In the formats' order, so "1v1, 2v2 only" reads naturally.
      formatIds: formats
        .filter((f) => modeFormats.some((mf) => mf.modeId === m.id && mf.formatId === f.id))
        .map((f) => f.id),
    })),
  }
}

export type ManagedTournamentRow = {
  id: string
  slug: string
  name: string
  host: { handle: string; name: string; official: boolean }
  status: (typeof tournaments.$inferSelect)["status"]
  startsAt: Date
  /** Whether the start time has passed. */
  started: boolean
  registrationDeadline: Date
  formatName: string
  modeName: string | null
  teamSize: number
  maxEntries: number
  entryFeeCents: number
  confirmedPlayers: number
  /** Featured at the top of the home page's list. */
  featured: boolean
}

/** Which tournaments a list shows. "featured" (on the home page now) is for admins. */
export type ManagedTournamentView = "upcoming" | "past" | "all" | "featured"

/** Every host's tournaments, for Baseline admins. */
export async function listTournamentsForAdmin(view: ManagedTournamentView): Promise<ManagedTournamentRow[]> {
  await io()
  await requireAdmin()
  return listManagedTournaments(view)
}

/** A host's tournaments, drafts included, for its workspace. */
export async function listHostTournaments(host: ManagedHost, view: ManagedTournamentView) {
  await io()
  return listManagedTournaments(view, host.id)
}

async function listManagedTournaments(view: ManagedTournamentView, hostId?: string): Promise<ManagedTournamentRow[]> {
  const byView: SQL | undefined =
    view === "upcoming"
      ? inArray(tournaments.status, ["draft", "published", "in_progress"])
      : view === "past"
        ? inArray(tournaments.status, ["completed", "canceled"])
        : view === "featured"
          ? and(isNotNull(tournaments.featuredAt), inArray(tournaments.status, ["published", "in_progress"]))
          : undefined
  const confirmed = db
    .select({ tournamentId: registrations.tournamentId, n: count().as("n") })
    .from(registrations)
    .where(eq(registrations.status, "confirmed"))
    .groupBy(registrations.tournamentId)
    .as("confirmed")
  const rows = await db
    .select({
      id: tournaments.id,
      slug: tournaments.slug,
      name: tournaments.name,
      host: { handle: hosts.handle, name: hosts.name, official: hosts.official },
      status: tournaments.status,
      startsAt: tournaments.startsAt,
      // The database clock keeps "now" out of rendering.
      started: sql<boolean>`${tournaments.startsAt} <= now()`,
      registrationDeadline: tournaments.registrationDeadline,
      rules: tournaments.rules,
      maxEntries: tournaments.maxEntries,
      entryFeeCents: tournaments.entryFeeCents,
      confirmedPlayers: sql<number>`coalesce(${confirmed.n}, 0)`.mapWith(Number),
      featured: sql<boolean>`${tournaments.featuredAt} is not null`,
    })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .leftJoin(confirmed, eq(confirmed.tournamentId, tournaments.id))
    .where(and(byView, hostId ? eq(tournaments.hostId, hostId) : undefined))
    .orderBy(
      view === "past"
        ? desc(tournaments.startsAt)
        : view === "featured"
          ? desc(tournaments.featuredAt)
          : asc(tournaments.startsAt)
    )
  return rows.map(({ rules, ...row }) => ({
    ...row,
    formatName: rules.formatName,
    modeName: rules.modeName ?? null,
    teamSize: rules.teamSize,
  }))
}

/** A tournament in the shape the tournament form edits (times in the community's time zone). */
export async function getTournamentFormValues(managed: ManagedTournament, timeZone: string) {
  await io()
  const id = managed.id
  const [t] = await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1)
  if (!t) return null
  const [places, [registered]] = await Promise.all([
    db.select().from(payoutPlaces).where(eq(payoutPlaces.tournamentId, id)).orderBy(asc(payoutPlaces.place)),
    db
      .select({ n: count() })
      .from(registrations)
      .where(and(eq(registrations.tournamentId, id), activeRegistration(new Date()))),
  ])
  const values: TournamentFormInput = {
    name: t.name,
    formatId: t.formatId,
    modeId: t.modeId ?? "",
    description: t.description ?? "",
    startsAt: utcToLocalInput(t.startsAt, timeZone),
    registrationDeadline: utcToLocalInput(t.registrationDeadline, timeZone),
    venueDetails: t.venueDetails,
    streamUrl: t.streamUrl ?? "",
    maxEntries: t.maxEntries,
    entryFee: t.entryFeeCents / 100,
    payoutKind: t.payoutKind,
    prizeCapMultiple: t.prizeCapMultiple ?? "",
    prizeNote: t.prizeNote ?? "",
    payoutPlaces: places.map((p) => ({
      value: t.payoutKind === "fixed" ? (p.amountCents ?? 0) / 100 : (p.basisPoints ?? 0) / 100,
    })),
    thirdPlaceMatch: t.thirdPlaceMatch,
    drawMode: t.drawMode,
    tier: t.tier ?? "open",
    scoring: t.scoring,
  }
  return {
    id: t.id,
    slug: t.slug,
    status: t.status,
    hasRegistrations: registered.n > 0,
    cover: t.coverUrl,
    values,
  }
}

export type TournamentHost = {
  id: string
  handle: string
  name: string
  verified: boolean
  official: boolean
  avatarUrl: string | null
}

export type TournamentSummary = {
  id: string
  slug: string
  name: string
  status: (typeof tournaments.$inferSelect)["status"]
  description: string | null
  startsAt: Date
  registrationDeadline: Date
  coverUrl: string | null
  /** Where it's streamed (a Discord channel or Twitch), if the host said. */
  streamUrl: string | null
  maxEntries: number
  entryFeeCents: number
  payoutKind: "fixed" | "percent"
  /** Percent prizes: each winner takes at most this many times the entry fee (null: no cap). */
  prizeCapMultiple: number | null
  /** Prizes beyond money, e.g. "Trophy + $50 gift card". */
  prizeNote: string | null
  thirdPlaceMatch: boolean
  /** Tour level: players rated in it or below may enter (null: Open). */
  tier: TierKey | null
  /** An admin featured it at the top of the home page's list. */
  featured: boolean
  /** The game, format and mode it's played in, among others. Join details are only for registered players. */
  rules: TournamentRules
  /** Who runs it. */
  host: TournamentHost
  payoutPlaces: { place: number; amountCents: number | null; basisPoints: number | null }[]
  occupancy: Occupancy
  /** Entry fees from confirmed players, net of refunds: what percent prizes are paid from. */
  poolCents: number
  state: RegistrationState
  /** Registration has closed but brackets haven't been drafted yet (page views trigger it). */
  bracketsDue: boolean
  /** Who won each bracket, once the tournament is over. */
  champions: string[]
}

type SummaryRow = typeof tournaments.$inferSelect & { host: TournamentHost }

async function summarize(rows: SummaryRow[], now: Date) {
  if (!rows.length) return []
  const ids = rows.map((r) => r.id)
  const finished = rows.filter((r) => r.status === "completed").map((r) => r.id)
  const [places, occupancies, winners, pools] = await Promise.all([
    db.select().from(payoutPlaces).where(inArray(payoutPlaces.tournamentId, ids)).orderBy(asc(payoutPlaces.place)),
    Promise.all(ids.map((id) => getOccupancy(db, id, now))),
    finished.length
      ? db
          .select({ tournamentId: placements.tournamentId, name: entries.name })
          .from(placements)
          .innerJoin(entries, eq(entries.id, placements.entryId))
          .where(
            and(inArray(placements.tournamentId, finished), eq(placements.placeFrom, 1), eq(placements.placeTo, 1))
          )
          .orderBy(asc(entries.name))
      : [],
    db
      .select({
        tournamentId: registrations.tournamentId,
        cents: sql<number>`coalesce(sum(${registrations.amountCents} - ${registrations.refundedCents}), 0)`.mapWith(
          Number
        ),
      })
      .from(registrations)
      .where(and(inArray(registrations.tournamentId, ids), eq(registrations.status, "confirmed")))
      .groupBy(registrations.tournamentId),
  ])
  const poolOf = new Map(pools.map((p) => [p.tournamentId, p.cents]))
  return rows.map((t, index): TournamentSummary => {
    const occupancy = occupancies[index]
    return {
      id: t.id,
      slug: t.slug,
      name: t.name,
      status: t.status,
      description: t.description,
      startsAt: t.startsAt,
      registrationDeadline: t.registrationDeadline,
      coverUrl: t.coverUrl,
      streamUrl: t.streamUrl,
      maxEntries: t.maxEntries,
      entryFeeCents: t.entryFeeCents,
      payoutKind: t.payoutKind,
      prizeCapMultiple: t.prizeCapMultiple,
      prizeNote: t.prizeNote,
      thirdPlaceMatch: t.thirdPlaceMatch,
      tier: t.tier,
      featured: t.featuredAt !== null,
      rules: t.rules,
      host: t.host,
      payoutPlaces: places
        .filter((p) => p.tournamentId === t.id)
        .map(({ place, amountCents, basisPoints }) => ({ place, amountCents, basisPoints })),
      occupancy,
      poolCents: poolOf.get(t.id) ?? 0,
      state: registrationState({ ...t, teamSize: t.rules.teamSize }, occupancy, now),
      bracketsDue: t.status === "published" && t.registrationDeadline <= now && t.autoGeneratedAt === null,
      champions: winners.filter((w) => w.tournamentId === t.id).map((w) => w.name),
    }
  })
}

const hostColumns = {
  id: hosts.id,
  handle: hosts.handle,
  name: hosts.name,
  verified: hosts.verified,
  official: hosts.official,
  avatarUrl: hosts.avatarUrl,
}

export type PublicTournamentView = "upcoming" | "past"

/** Tournaments players can still look forward to: open for registration, or live. */
export const UPCOMING_STATUSES = ["published", "in_progress"] as const

/** Tournaments per page of the public list: fills whole rows of two or three cards. */
export const PUBLIC_TOURNAMENTS_PAGE_SIZE = 24

/**
 * One page of public tournaments, with how many there are in all. Upcoming =
 * published or live, soonest first; past = completed or canceled, latest first.
 * Optionally only one format and/or court surface.
 */
export async function listPublicTournaments({
  view,
  formatId,
  modeId,
  page = 1,
}: {
  view: PublicTournamentView
  formatId?: string
  modeId?: string
  page?: number
}) {
  await io()
  const now = new Date()
  const where = and(
    view === "upcoming"
      ? inArray(tournaments.status, UPCOMING_STATUSES)
      : inArray(tournaments.status, ["completed", "canceled"]),
    formatId ? eq(tournaments.formatId, formatId) : undefined,
    modeId ? eq(tournaments.modeId, modeId) : undefined
  )
  const [rows, [total]] = await Promise.all([
    db
      .select({ t: tournaments, host: hostColumns })
      .from(tournaments)
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(where)
      // The ID breaks ties, so tournaments starting at the same time never move between pages.
      .orderBy(view === "upcoming" ? asc(tournaments.startsAt) : desc(tournaments.startsAt), asc(tournaments.id))
      .limit(PUBLIC_TOURNAMENTS_PAGE_SIZE)
      .offset((page - 1) * PUBLIC_TOURNAMENTS_PAGE_SIZE),
    db.select({ n: count() }).from(tournaments).where(where),
  ])
  return {
    total: total.n,
    tournaments: await summarize(
      rows.map((r) => ({ ...r.t, host: r.host })),
      now
    ),
  }
}

/** Upcoming tournaments in the next weeks, for the home page. */
export async function listUpcomingTournaments(limit: number) {
  await io()
  const now = new Date()
  const rows = await db
    .select({ t: tournaments, host: hostColumns })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(
      and(
        inArray(tournaments.status, UPCOMING_STATUSES),
        gte(tournaments.startsAt, new Date(now.getTime() - 12 * 3600_000))
      )
    )
    .orderBy(asc(tournaments.startsAt))
    .limit(limit)
  return summarize(
    rows.map((r) => ({ ...r.t, host: r.host })),
    now
  )
}

/** Tournaments an admin featured on the home page (newest pick first) that are still open or live. */
export async function listFeaturedTournaments(limit: number) {
  await io()
  const now = new Date()
  const rows = await db
    .select({ t: tournaments, host: hostColumns })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(and(isNotNull(tournaments.featuredAt), inArray(tournaments.status, UPCOMING_STATUSES)))
    .orderBy(desc(tournaments.featuredAt))
    .limit(limit)
  return summarize(
    rows.map((r) => ({ ...r.t, host: r.host })),
    now
  )
}

export async function getTournamentBySlug(slug: string, { includeDrafts = false } = {}) {
  await io()
  const [row] = await db
    .select({ t: tournaments, host: hostColumns })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(eq(tournaments.slug, slug))
    .limit(1)
  if (!row || (row.t.status === "draft" && !includeDrafts)) return null
  const [summary] = await summarize([{ ...row.t, host: row.host }], new Date())
  return summary
}

/** A tournament for the people who run it, drafts included. */
export async function getManagedTournament(managed: ManagedTournament) {
  await io()
  return summaryById(managed.id)
}

/** How players join, for the people who run it. */
export async function getManagedJoinDetails(managed: ManagedTournament) {
  await io()
  const [row] = await db
    .select({ details: tournaments.venueDetails })
    .from(tournaments)
    .where(eq(tournaments.id, managed.id))
    .limit(1)
  return row?.details ?? null
}

/** A tournament players can see: anything but a draft. */
export async function getPublicTournamentById(id: string) {
  await io()
  const summary = await summaryById(id)
  return summary && summary.status !== "draft" ? summary : null
}

async function summaryById(id: string) {
  const [row] = await db
    .select({ t: tournaments, host: hostColumns })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(eq(tournaments.id, id))
    .limit(1)
  if (!row) return null
  const [summary] = await summarize([{ ...row.t, host: row.host }], new Date())
  return summary
}

export type Entrant = {
  userId: string
  handle: string
  fullName: string
  photoUrl: string | null
  teamName: string | null
}

/** Confirmed registrants (public), for the "who's playing" list. */
export async function listEntrants(tournamentId: string): Promise<Entrant[]> {
  await io()
  return db
    .select({
      userId: registrations.userId,
      handle: playerProfiles.handle,
      fullName: playerProfiles.fullName,
      photoUrl: playerProfiles.photoUrl,
      teamName: teams.name,
    })
    .from(registrations)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, registrations.userId))
    .leftJoin(teams, eq(teams.id, registrations.teamId))
    .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "confirmed")))
    .orderBy(asc(teams.name), asc(registrations.confirmedAt))
}
