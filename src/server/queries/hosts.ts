import "server-only"

import { and, asc, count, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { io } from "next/cache"

import { db } from "@/lib/db"
import {
  hostInvites,
  hostMembers,
  hosts,
  hostStrikes,
  playerProfiles,
  registrations,
  tournaments,
  user,
} from "@/lib/db/schema"
import type { HostRoleName } from "@/lib/hosts/input"
import { strikeCounts, type StrikeKind } from "@/lib/hosts/strikes"
import type { ManagedHost, ManagedTournament } from "@/server/authz"
import { activeRegistration } from "@/server/services/tournaments"

/** Baseline's own host, which admins run (every database has it: see ensureBaseline). */
export async function getOfficialHost() {
  await io()
  const [host] = await db
    .select({ id: hosts.id, handle: hosts.handle, name: hosts.name })
    .from(hosts)
    .where(eq(hosts.official, true))
    .limit(1)
  return host ?? null
}

const hostCard = {
  id: hosts.id,
  handle: hosts.handle,
  name: hosts.name,
  avatarUrl: hosts.avatarUrl,
  verified: hosts.verified,
  status: hosts.status,
}

export type MyHost = {
  id: string
  handle: string
  name: string
  avatarUrl: string | null
  verified: boolean
  status: "active" | "paused" | "suspended"
  role: HostRoleName
}

/** The hosts a user is on the team of (accepted), by name. Baseline's own host has no team. */
export async function listMyHosts(userId: string): Promise<MyHost[]> {
  await io()
  return db
    .select({ ...hostCard, role: hostMembers.role })
    .from(hostMembers)
    .innerJoin(hosts, eq(hosts.id, hostMembers.hostId))
    .where(and(eq(hostMembers.userId, userId), isNotNull(hostMembers.acceptedAt), eq(hosts.official, false)))
    .orderBy(asc(hosts.name))
}

const inviter = alias(user, "inviter")
const inviterProfile = alias(playerProfiles, "inviter_profile")

/** Team invites waiting for the user's answer, newest first. */
export async function listMyTeamInvites(userId: string) {
  await io()
  return db
    .select({
      host: hostCard,
      role: hostMembers.role,
      invitedAt: hostMembers.createdAt,
      invitedBy: sql<string | null>`coalesce(${inviterProfile.fullName}, ${inviter.name})`,
    })
    .from(hostMembers)
    .innerJoin(hosts, eq(hosts.id, hostMembers.hostId))
    .leftJoin(inviter, eq(inviter.id, hostMembers.invitedBy))
    .leftJoin(inviterProfile, eq(inviterProfile.userId, hostMembers.invitedBy))
    .where(and(eq(hostMembers.userId, userId), isNull(hostMembers.acceptedAt), eq(hosts.official, false)))
    .orderBy(desc(hostMembers.createdAt))
}

/** Whether the user is on any host's team or has an invite waiting (for showing the workspace in menus). */
export async function hasHostWork(userId: string) {
  await io()
  const [row] = await db
    .select({ hostId: hostMembers.hostId })
    .from(hostMembers)
    .innerJoin(hosts, eq(hosts.id, hostMembers.hostId))
    .where(and(eq(hostMembers.userId, userId), eq(hosts.official, false)))
    .limit(1)
  return Boolean(row)
}

/** A host's page, for its workspace. */
export async function getHostProfile(host: ManagedHost) {
  await io()
  const [row] = await db
    .select({
      id: hosts.id,
      handle: hosts.handle,
      name: hosts.name,
      bio: hosts.bio,
      avatarUrl: hosts.avatarUrl,
      bannerUrl: hosts.bannerUrl,
      verified: hosts.verified,
      official: hosts.official,
      status: hosts.status,
      statusReason: hosts.statusReason,
    })
    .from(hosts)
    .where(eq(hosts.id, host.id))
    .limit(1)
  return row ?? null
}

export type TeamMember = {
  userId: string
  name: string
  handle: string | null
  photoUrl: string | null
  role: HostRoleName
  /** Null while the invite waits for an answer. */
  acceptedAt: Date | null
  invitedAt: Date
}

/** A host's team: members (owners first), then invites still waiting. No emails: teams see each other's cards. */
export async function listHostTeam(host: ManagedHost): Promise<TeamMember[]> {
  await io()
  const rows = await db
    .select({
      userId: hostMembers.userId,
      name: sql<string>`coalesce(${playerProfiles.fullName}, ${user.name})`,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
      role: hostMembers.role,
      acceptedAt: hostMembers.acceptedAt,
      invitedAt: hostMembers.createdAt,
    })
    .from(hostMembers)
    .innerJoin(user, eq(user.id, hostMembers.userId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, hostMembers.userId))
    .where(eq(hostMembers.hostId, host.id))
  const rank = { owner: 0, cohost: 1, scorekeeper: 2 }
  return rows.sort(
    (a, b) =>
      Number(a.acceptedAt === null) - Number(b.acceptedAt === null) ||
      rank[a.role] - rank[b.role] ||
      a.name.localeCompare(b.name)
  )
}

/** What a host's dashboard counts. */
export async function getHostStats(host: ManagedHost) {
  await io()
  const [byStatus, [team]] = await Promise.all([
    db
      .select({ status: tournaments.status, n: count() })
      .from(tournaments)
      .where(eq(tournaments.hostId, host.id))
      .groupBy(tournaments.status),
    db
      .select({ n: count() })
      .from(hostMembers)
      .where(and(eq(hostMembers.hostId, host.id), isNotNull(hostMembers.acceptedAt))),
  ])
  const of = (...statuses: string[]) =>
    byStatus.filter((r) => statuses.includes(r.status)).reduce((sum, r) => sum + r.n, 0)
  return {
    upcoming: of("draft", "published", "in_progress"),
    completed: of("completed"),
    canceled: of("canceled"),
    team: team?.n ?? 0,
  }
}

export type TournamentInvite = {
  userId: string
  name: string
  handle: string
  photoUrl: string | null
  sentAt: Date
  sentBy: string | null
  /** They've signed up (or are paying). */
  registered: boolean
}

const sender = alias(user, "sender")
const senderProfile = alias(playerProfiles, "sender_profile")

/** Who the host invited to a tournament, newest first, and whether they've signed up. */
export async function listTournamentInvites(managed: ManagedTournament): Promise<TournamentInvite[]> {
  await io()
  const now = new Date()
  const signedUp = db
    .select({ userId: registrations.userId })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, managed.id), activeRegistration(now)))
  const rows = await db
    .select({
      userId: hostInvites.invitedUserId,
      name: playerProfiles.fullName,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
      sentAt: hostInvites.createdAt,
      sentBy: sql<string | null>`coalesce(${senderProfile.fullName}, ${sender.name})`,
      registered: sql<boolean>`${hostInvites.invitedUserId} in (${signedUp})`,
    })
    .from(hostInvites)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, hostInvites.invitedUserId))
    .leftJoin(sender, eq(sender.id, hostInvites.sentBy))
    .leftJoin(senderProfile, eq(senderProfile.userId, hostInvites.sentBy))
    .where(eq(hostInvites.tournamentId, managed.id))
    .orderBy(desc(hostInvites.createdAt))
  return rows
}

/** Invites the host sent in the last 24 hours (they're capped per day). */
export async function countInvitesToday(managed: ManagedTournament) {
  await io()
  const [row] = await db
    .select({ n: count() })
    .from(hostInvites)
    .where(and(eq(hostInvites.hostId, managed.hostId), gt(hostInvites.createdAt, sql`now() - interval '24 hours'`)))
  return row?.n ?? 0
}

export type HostStrike = {
  id: string
  kind: StrikeKind
  note: string | null
  createdAt: Date
  tournament: { id: string; name: string }
}

/** The strikes that count against a host right now, newest first, for its workspace. */
export async function listActiveStrikes(host: ManagedHost): Promise<HostStrike[]> {
  await io()
  const rows = await db
    .select({
      id: hostStrikes.id,
      kind: hostStrikes.kind,
      note: hostStrikes.note,
      createdAt: hostStrikes.createdAt,
      voidedAt: hostStrikes.voidedAt,
      tournament: { id: tournaments.id, name: tournaments.name },
    })
    .from(hostStrikes)
    .innerJoin(tournaments, eq(tournaments.id, hostStrikes.tournamentId))
    .where(and(eq(hostStrikes.hostId, host.id), isNull(hostStrikes.voidedAt)))
    .orderBy(desc(hostStrikes.createdAt))
  const now = new Date()
  return rows.filter((strike) => strikeCounts(strike, now)).map(({ voidedAt: _voidedAt, ...strike }) => strike)
}
