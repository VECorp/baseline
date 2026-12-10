import "server-only"

import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { hostMembers, hosts, hostStrikes, playerProfiles, tournamentReports, tournaments, user } from "@/lib/db/schema"
import type { HostRoleName } from "@/lib/hosts/input"
import { countActiveStrikes, type StrikeKind } from "@/lib/hosts/strikes"
import { requireAdmin } from "@/server/session"
import { containsPattern } from "./search"

// Hosts as Baseline admins see them: their standing, strikes and reports.

export const HOST_FILTERS = ["all", "paused", "suspended", "unverified"] as const
export type HostFilter = (typeof HOST_FILTERS)[number]
export const HOSTS_PAGE_SIZE = 25

type HostStatus = "active" | "paused" | "suspended"

export type AdminHostRow = {
  id: string
  handle: string
  name: string
  avatarUrl: string | null
  verified: boolean
  official: boolean
  status: HostStatus
  createdAt: Date
  tournaments: number
  /** Not finished yet: drafts, published and live. */
  upcoming: number
  team: number
  activeStrikes: number
  openReports: number
}

const UNFINISHED = ["draft", "published", "in_progress"] as const

/** Each host's strikes that count right now, by host. */
async function activeStrikesByHost(hostIds: string[], now: Date) {
  if (!hostIds.length) return new Map<string, number>()
  const rows = await db
    .select({ hostId: hostStrikes.hostId, createdAt: hostStrikes.createdAt, voidedAt: hostStrikes.voidedAt })
    .from(hostStrikes)
    .where(and(inArray(hostStrikes.hostId, hostIds), isNull(hostStrikes.voidedAt)))
  return new Map(
    hostIds.map((id) => [
      id,
      countActiveStrikes(
        rows.filter((r) => r.hostId === id),
        now
      ),
    ])
  )
}

/** Hosts, Baseline's own first, then by name; searched by name or handle. */
export async function listHostsForAdmin({ q, filter, page }: { q: string; filter: HostFilter; page: number }) {
  await io()
  await requireAdmin()
  const conditions: SQL[] = []
  const term = q.trim()
  if (term) conditions.push(or(ilike(hosts.name, containsPattern(term)), ilike(hosts.handle, containsPattern(term)))!)
  if (filter === "paused") conditions.push(eq(hosts.status, "paused"))
  if (filter === "suspended") conditions.push(eq(hosts.status, "suspended"))
  if (filter === "unverified") conditions.push(eq(hosts.verified, false), eq(hosts.official, false))
  const where = conditions.length ? and(...conditions) : undefined

  const events = db
    .select({
      hostId: tournaments.hostId,
      total: count().as("total"),
      upcoming: sql<number>`count(*) filter (where ${inArray(tournaments.status, [...UNFINISHED])})`.as("upcoming"),
    })
    .from(tournaments)
    .groupBy(tournaments.hostId)
    .as("events")
  const team = db
    .select({ hostId: hostMembers.hostId, n: count().as("team_n") })
    .from(hostMembers)
    .where(isNotNull(hostMembers.acceptedAt))
    .groupBy(hostMembers.hostId)
    .as("team")
  const reports = db
    .select({ hostId: tournaments.hostId, n: count().as("reports_n") })
    .from(tournamentReports)
    .innerJoin(tournaments, eq(tournaments.id, tournamentReports.tournamentId))
    .where(eq(tournamentReports.status, "open"))
    .groupBy(tournaments.hostId)
    .as("reports")

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: hosts.id,
        handle: hosts.handle,
        name: hosts.name,
        avatarUrl: hosts.avatarUrl,
        verified: hosts.verified,
        official: hosts.official,
        status: hosts.status,
        createdAt: hosts.createdAt,
        tournaments: sql<number>`coalesce(${events.total}, 0)`.mapWith(Number),
        upcoming: sql<number>`coalesce(${events.upcoming}, 0)`.mapWith(Number),
        team: sql<number>`coalesce(${team.n}, 0)`.mapWith(Number),
        openReports: sql<number>`coalesce(${reports.n}, 0)`.mapWith(Number),
      })
      .from(hosts)
      .leftJoin(events, eq(events.hostId, hosts.id))
      .leftJoin(team, eq(team.hostId, hosts.id))
      .leftJoin(reports, eq(reports.hostId, hosts.id))
      .where(where)
      .orderBy(desc(hosts.official), asc(sql`lower(${hosts.name})`), asc(hosts.id))
      .limit(HOSTS_PAGE_SIZE)
      .offset((page - 1) * HOSTS_PAGE_SIZE),
    db.select({ n: count() }).from(hosts).where(where),
  ])
  const strikes = await activeStrikesByHost(
    rows.map((r) => r.id),
    new Date()
  )
  return {
    total: total.n,
    rows: rows.map((row): AdminHostRow => ({ ...row, activeStrikes: strikes.get(row.id) ?? 0 })),
  }
}

/** Paused hosts: strikes paused them, and an admin needs to review them. */
export async function countHostsToReview() {
  await io()
  await requireAdmin()
  const [row] = await db.select({ n: count() }).from(hosts).where(eq(hosts.status, "paused"))
  return row?.n ?? 0
}

/** Paused hosts, longest waiting first (the dashboard's to-dos). */
export async function listPausedHosts() {
  await io()
  await requireAdmin()
  return db
    .select({ handle: hosts.handle, name: hosts.name, since: hosts.statusChangedAt })
    .from(hosts)
    .where(eq(hosts.status, "paused"))
    .orderBy(asc(hosts.statusChangedAt))
}

export type AdminHostStrike = {
  id: string
  kind: StrikeKind
  note: string | null
  createdAt: Date
  tournament: { id: string; name: string }
  voidedAt: Date | null
  voidNote: string | null
  voidedBy: string | null
}

export type AdminHostTournament = {
  id: string
  name: string
  slug: string
  status: "draft" | "published" | "in_progress" | "completed" | "canceled"
  startsAt: Date
  started: boolean
  entryFeeCents: number
}

export type AdminHostMember = {
  userId: string
  name: string
  handle: string | null
  role: HostRoleName
  acceptedAt: Date | null
}

/** How many of a host's tournaments its admin page lists: the next ones coming up, then the latest finished. */
export const UPCOMING_SHOWN = 10
export const FINISHED_SHOWN = 5

const voider = alias(user, "voider")
const voiderProfile = alias(playerProfiles, "voider_profile")
const creator = alias(user, "creator")
const creatorProfile = alias(playerProfiles, "creator_profile")

/** Everything an admin needs to review one host: its standing, strikes, tournaments and team. */
export async function getHostForAdmin(handle: string) {
  await io()
  await requireAdmin()
  const [host] = await db
    .select({
      id: hosts.id,
      handle: hosts.handle,
      name: hosts.name,
      bio: hosts.bio,
      avatarUrl: hosts.avatarUrl,
      verified: hosts.verified,
      official: hosts.official,
      status: hosts.status,
      statusReason: hosts.statusReason,
      statusChangedAt: hosts.statusChangedAt,
      createdAt: hosts.createdAt,
      createdBy: sql<string | null>`coalesce(${creatorProfile.fullName}, ${creator.name})`,
    })
    .from(hosts)
    .leftJoin(creator, eq(creator.id, hosts.createdBy))
    .leftJoin(creatorProfile, eq(creatorProfile.userId, hosts.createdBy))
    .where(eq(sql`lower(${hosts.handle})`, handle.toLowerCase()))
    .limit(1)
  if (!host) return null

  const tournamentColumns = {
    id: tournaments.id,
    name: tournaments.name,
    slug: tournaments.slug,
    status: tournaments.status,
    startsAt: tournaments.startsAt,
    // The database clock keeps "now" out of rendering.
    started: sql<boolean>`${tournaments.startsAt} <= now()`,
    entryFeeCents: tournaments.entryFeeCents,
  }
  const [strikes, unfinished, finished, counts, team, [reports]] = await Promise.all([
    db
      .select({
        id: hostStrikes.id,
        kind: hostStrikes.kind,
        note: hostStrikes.note,
        createdAt: hostStrikes.createdAt,
        tournament: { id: tournaments.id, name: tournaments.name },
        voidedAt: hostStrikes.voidedAt,
        voidNote: hostStrikes.voidNote,
        voidedBy: sql<string | null>`coalesce(${voiderProfile.fullName}, ${voider.name})`,
      })
      .from(hostStrikes)
      .innerJoin(tournaments, eq(tournaments.id, hostStrikes.tournamentId))
      .leftJoin(voider, eq(voider.id, hostStrikes.voidedBy))
      .leftJoin(voiderProfile, eq(voiderProfile.userId, hostStrikes.voidedBy))
      .where(eq(hostStrikes.hostId, host.id))
      .orderBy(desc(hostStrikes.createdAt)),
    db
      .select(tournamentColumns)
      .from(tournaments)
      .where(and(eq(tournaments.hostId, host.id), inArray(tournaments.status, [...UNFINISHED])))
      .orderBy(asc(tournaments.startsAt))
      .limit(UPCOMING_SHOWN),
    db
      .select(tournamentColumns)
      .from(tournaments)
      .where(and(eq(tournaments.hostId, host.id), inArray(tournaments.status, ["completed", "canceled"])))
      .orderBy(desc(tournaments.startsAt))
      .limit(FINISHED_SHOWN),
    db
      .select({
        unfinished: sql<number>`count(*) filter (where ${inArray(tournaments.status, [...UNFINISHED])})`.mapWith(
          Number
        ),
        total: count(),
      })
      .from(tournaments)
      .where(eq(tournaments.hostId, host.id)),
    db
      .select({
        userId: hostMembers.userId,
        name: sql<string>`coalesce(${playerProfiles.fullName}, ${user.name})`,
        handle: playerProfiles.handle,
        role: hostMembers.role,
        acceptedAt: hostMembers.acceptedAt,
      })
      .from(hostMembers)
      .innerJoin(user, eq(user.id, hostMembers.userId))
      .leftJoin(playerProfiles, eq(playerProfiles.userId, hostMembers.userId))
      .where(eq(hostMembers.hostId, host.id)),
    db
      .select({ n: count() })
      .from(tournamentReports)
      .innerJoin(tournaments, eq(tournaments.id, tournamentReports.tournamentId))
      .where(and(eq(tournaments.hostId, host.id), eq(tournamentReports.status, "open"))),
  ])
  const rank = { owner: 0, cohost: 1, scorekeeper: 2 }
  return {
    ...host,
    strikes: strikes as AdminHostStrike[],
    activeStrikes: countActiveStrikes(strikes, new Date()),
    tournaments: [...unfinished, ...finished] as AdminHostTournament[],
    /** How many it has, of which haven't finished (the list shows only some). */
    tournamentCount: { unfinished: counts[0]?.unfinished ?? 0, total: counts[0]?.total ?? 0 },
    team: (team as AdminHostMember[]).sort(
      (a, b) =>
        Number(a.acceptedAt === null) - Number(b.acceptedAt === null) ||
        rank[a.role] - rank[b.role] ||
        a.name.localeCompare(b.name)
    ),
    openReports: reports?.n ?? 0,
  }
}

export type AdminHost = NonNullable<Awaited<ReturnType<typeof getHostForAdmin>>>

export type HostOption = {
  id: string
  handle: string
  name: string
  avatarUrl: string | null
  official: boolean
  verified: boolean
}

/** Active hosts a tournament can move to, by name or handle (Baseline's own first). */
export async function searchHostsToMoveTo(q: string, { exclude }: { exclude?: string } = {}): Promise<HostOption[]> {
  await requireAdmin()
  const term = q.trim()
  return db
    .select({
      id: hosts.id,
      handle: hosts.handle,
      name: hosts.name,
      avatarUrl: hosts.avatarUrl,
      official: hosts.official,
      verified: hosts.verified,
    })
    .from(hosts)
    .where(
      and(
        eq(hosts.status, "active"),
        exclude ? ne(hosts.id, exclude) : undefined,
        term ? or(ilike(hosts.name, containsPattern(term)), ilike(hosts.handle, containsPattern(term))) : undefined
      )
    )
    .orderBy(desc(hosts.official), asc(sql`lower(${hosts.name})`))
    .limit(8)
}
