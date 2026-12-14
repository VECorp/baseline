import "server-only"

import { and, eq, inArray, sql } from "drizzle-orm"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"
import { z } from "zod"

import { db } from "@/lib/db"
import {
  appSettings,
  divisions,
  engineFlags,
  entries,
  hostMembers,
  hostRole,
  hosts,
  hostStatus,
  matches,
  payments,
  payouts,
  refunds,
  registrations,
  teams,
  tournaments,
} from "@/lib/db/schema"
import { manageTournamentPath, type TournamentSection } from "@/lib/hosts/paths"
import { CONFIRM_EMAIL_FIRST, hasConfirmedEmail } from "./confirm-email"
import { ActionError, NOT_FOUND } from "./errors"
import { getCurrentUser, type SessionUser } from "./session"

// Who may manage what. Baseline admins manage everything. Anyone else manages
// a tournament through the host that runs it, as a member who accepted, by
// role: owners and co-hosts run its tournaments, scorekeepers only enter
// results, and only owners change the host itself. Baseline's official host
// has no members: admins run it through their admin role.

export type HostRole = (typeof hostRole.enumValues)[number]
export type HostStatus = (typeof hostStatus.enumValues)[number]

/** What managing a tournament takes. */
export type Capability =
  /** Enter and correct match results. */
  | "score"
  /** Run it: its details, brackets, schedule, prizes, and canceling it. */
  | "run"
  /** Publish it. The host has to be in good standing. */
  | "list"
  /** Entry fees, refunds and adding players directly: Baseline admins only, for now. */
  | "admin"

/** What managing a host takes. */
export type HostCapability =
  /** Open its workspace and see its team: any member. */
  | "view"
  /** Create tournaments under it. The host has to be in good standing. */
  | "list"
  /** Change its page and its members. */
  | "own"

const ROLE_CAN: Record<HostRole, ReadonlySet<Capability | HostCapability>> = {
  owner: new Set(["view", "score", "run", "list", "own"]),
  cohost: new Set(["view", "score", "run", "list"]),
  scorekeeper: new Set(["view", "score"]),
}

/** Why a member's role falls short. */
const ROLE_SHORT: Record<Capability | HostCapability, string> = {
  view: "Only the host's members can do that.",
  score: "Only the host's members can enter results.",
  run: "Scorekeepers can only enter and correct results.",
  list: "Only the host's owners and co-hosts can create and publish tournaments.",
  admin: "Only Baseline admins can do that.",
  own: "Only the host's owners can do that.",
}

/** How someone came to manage a tournament or host: as a Baseline admin, or by their role on the host. */
export type Access = "admin" | HostRole

declare const checked: unique symbol

/**
 * A tournament the signed-in user was checked to manage. Only this module
 * makes them, so a query that takes one can't be reached without the check.
 */
export type ManagedTournament = {
  readonly id: string
  readonly hostId: string
  /** For links into the host's workspace. */
  readonly hostHandle: string
  readonly access: Access
  readonly [checked]: true
}

/** A host the signed-in user was checked to manage (see ManagedTournament). */
export type ManagedHost = {
  readonly id: string
  readonly handle: string
  readonly name: string
  /** Baseline's own host, which admins run. */
  readonly official: boolean
  readonly access: Access
  readonly [checked]: true
}

/** The fields an action can name its tournament by: each holds the ID of a row that belongs to one tournament. */
export const TOURNAMENT_KEYS = [
  "tournamentId",
  "divisionId",
  "matchId",
  "entryId",
  "registrationId",
  "teamId",
  "flagId",
  "payoutId",
  "paymentId",
  "refundId",
] as const
export type TournamentKeyField = (typeof TOURNAMENT_KEYS)[number]

/** One of a tournament's rows, by ID, e.g. `{ divisionId }`. */
export type TournamentKey = { [K in TournamentKeyField]: { [P in K]: string } }[TournamentKeyField]

/** The ID of the tournament a row belongs to, as a subquery: one lookup, whatever the row. */
function tournamentIdOf(field: Exclude<TournamentKeyField, "tournamentId">, id: string) {
  switch (field) {
    case "divisionId":
      return db.select({ id: divisions.tournamentId }).from(divisions).where(eq(divisions.id, id))
    case "matchId":
      return db
        .select({ id: divisions.tournamentId })
        .from(matches)
        .innerJoin(divisions, eq(divisions.id, matches.divisionId))
        .where(eq(matches.id, id))
    case "entryId":
      return db.select({ id: entries.tournamentId }).from(entries).where(eq(entries.id, id))
    case "registrationId":
      return db.select({ id: registrations.tournamentId }).from(registrations).where(eq(registrations.id, id))
    case "teamId":
      return db.select({ id: teams.tournamentId }).from(teams).where(eq(teams.id, id))
    case "flagId":
      return db.select({ id: engineFlags.tournamentId }).from(engineFlags).where(eq(engineFlags.id, id))
    case "payoutId":
      return db.select({ id: payouts.tournamentId }).from(payouts).where(eq(payouts.id, id))
    case "paymentId":
      return db.select({ id: payments.tournamentId }).from(payments).where(eq(payments.id, id))
    case "refundId":
      return db
        .select({ id: payments.tournamentId })
        .from(refunds)
        .innerJoin(payments, eq(payments.id, refunds.paymentId))
        .where(eq(refunds.id, id))
  }
}

const hostFacts = {
  id: hosts.id,
  handle: hosts.handle,
  name: hosts.name,
  status: hosts.status,
  official: hosts.official,
  verified: hosts.verified,
}

type HostFacts = { id: string; handle: string; name: string; status: HostStatus; official: boolean; verified: boolean }
type Membership = { role: HostRole | null; acceptedAt: Date | null }

async function hostingOpen() {
  const [settings] = await db.select({ open: appSettings.hostingOpen }).from(appSettings).limit(1)
  return settings?.open ?? false
}

/** How `user` may manage the host's tournaments (or the host), or why they can't. */
async function decide(user: SessionUser, host: HostFacts, member: Membership, need: Capability | HostCapability) {
  if (user.role === "admin") return "admin" as const
  // Not a member yet (or ever), or the official host, which admins run alone: as if it didn't exist.
  if (!member.role || !member.acceptedAt || host.official) throw new ActionError(NOT_FOUND)
  if (host.status === "suspended") {
    throw new ActionError(`${host.name} is suspended, so Baseline is running its tournaments for now.`)
  }
  if (!ROLE_CAN[member.role].has(need)) throw new ActionError(ROLE_SHORT[need])
  if (need === "list") {
    if (host.status === "paused") {
      throw new ActionError(
        `${host.name} is paused until Baseline reviews its strikes, so it can't create or publish tournaments.`
      )
    }
    // While hosting is closed, only hosts Baseline verified put new tournaments on the calendar.
    if (!host.verified && !(await hostingOpen())) {
      throw new ActionError("Only verified hosts can create and publish tournaments right now.")
    }
  }
  return member.role
}

/**
 * Checks that `user` may do `need` on the tournament `key` belongs to, and
 * returns it. Refuses with the same words whether it doesn't exist or isn't
 * theirs (NOT_FOUND); members whose role or host falls short are told why.
 */
export async function authorizeTournament(
  user: SessionUser,
  key: TournamentKey,
  need: Capability
): Promise<ManagedTournament> {
  // Before anything is looked up, so it says nothing about the tournament.
  if (user.role !== "admin" && !hasConfirmedEmail(user)) throw new ActionError(CONFIRM_EMAIL_FIRST)
  const [field, id] = Object.entries(key)[0] as [TournamentKeyField, string]
  if (!z.uuid().safeParse(id).success) throw new ActionError(NOT_FOUND)
  const [row] = await db
    .select({ id: tournaments.id, host: hostFacts, role: hostMembers.role, acceptedAt: hostMembers.acceptedAt })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .leftJoin(hostMembers, and(eq(hostMembers.hostId, hosts.id), eq(hostMembers.userId, user.id)))
    .where(field === "tournamentId" ? eq(tournaments.id, id) : inArray(tournaments.id, tournamentIdOf(field, id)))
    .limit(1)
  if (!row) throw new ActionError(NOT_FOUND)
  const access = await decide(user, row.host, row, need)
  return { id: row.id, hostId: row.host.id, hostHandle: row.host.handle, access } as ManagedTournament
}

/** A host by its ID (actions) or its handle (workspace URLs). */
export type HostRef = { hostId: string } | { handle: string }

/** Checks that `user` may do `need` on a host, and returns it (see authorizeTournament). */
export async function authorizeHost(user: SessionUser, ref: HostRef, need: HostCapability): Promise<ManagedHost> {
  if (user.role !== "admin" && !hasConfirmedEmail(user)) throw new ActionError(CONFIRM_EMAIL_FIRST)
  if ("hostId" in ref && !z.uuid().safeParse(ref.hostId).success) throw new ActionError(NOT_FOUND)
  const [row] = await db
    .select({ host: hostFacts, role: hostMembers.role, acceptedAt: hostMembers.acceptedAt })
    .from(hosts)
    .leftJoin(hostMembers, and(eq(hostMembers.hostId, hosts.id), eq(hostMembers.userId, user.id)))
    // Handles are stored lowercase; lower() matches the unique index.
    .where("hostId" in ref ? eq(hosts.id, ref.hostId) : eq(sql`lower(${hosts.handle})`, ref.handle.toLowerCase()))
    .limit(1)
  if (!row) throw new ActionError(NOT_FOUND)
  const access = await decide(user, row.host, row, need)
  const { id, handle, name, official } = row.host
  return { id, handle, name, official, access } as ManagedHost
}

/** Whether `user` may start a host page: admins always; anyone with a confirmed email once hosting is open. */
export async function canCreateHost(user: SessionUser) {
  if (user.role === "admin") return true
  return hasConfirmedEmail(user) && (await hostingOpen())
}

/**
 * Whether `access` allows `need` by role alone. Listing also depends on the
 * host's standing: ask canOnHost or canOnTournament for that.
 */
export function roleAllows(access: Access, need: Capability | HostCapability) {
  if (access === "admin") return true
  return need !== "admin" && ROLE_CAN[access].has(need)
}

/** For pages: whether the signed-in user may `need` on the host (e.g. to show a button), without a 404. */
export const canOnHost = cache(async (handle: string, need: HostCapability) => {
  const user = await getCurrentUser()
  if (!user) return false
  try {
    await authorizeHost(user, { handle }, need)
    return true
  } catch (error) {
    if (error instanceof ActionError) return false
    throw error
  }
})

/** For pages: whether the signed-in user may `need` on the tournament, without a 404. */
export const canOnTournament = cache(async (tournamentId: string, need: Capability) => {
  const user = await getCurrentUser()
  if (!user) return false
  try {
    await authorizeTournament(user, { tournamentId }, need)
    return true
  } catch (error) {
    if (error instanceof ActionError) return false
    throw error
  }
})

/**
 * For pages: the tournament, if the signed-in user may `need` on it, and a
 * 404 for everyone else. Each page calls it itself: a layout's check doesn't
 * stop its pages from rendering.
 */
export const requireManagedTournament = cache(
  async (tournamentId: string, need: Capability): Promise<ManagedTournament> => {
    const user = await getCurrentUser()
    if (!user) notFound()
    try {
      return await authorizeTournament(user, { tournamentId }, need)
    } catch (error) {
      if (error instanceof ActionError) notFound()
      throw error
    }
  }
)

/**
 * For workspace pages: the tournament at /manage/{handle}/tournaments/{id},
 * checked like requireManagedTournament. If it's another host's (it moved),
 * people who may manage it are sent to its page under that host.
 */
export async function requireHostTournament(
  handle: string,
  tournamentId: string,
  need: Capability,
  section?: TournamentSection
): Promise<ManagedTournament> {
  const managed = await requireManagedTournament(tournamentId, need)
  if (managed.hostHandle.toLowerCase() !== handle.toLowerCase()) {
    redirect(manageTournamentPath(managed.hostHandle, managed.id, section))
  }
  return managed
}

/** For pages: the host with this handle, if the signed-in user may `need` on it, and a 404 for everyone else. */
export const requireManagedHost = cache(async (handle: string, need: HostCapability): Promise<ManagedHost> => {
  const user = await getCurrentUser()
  if (!user) notFound()
  try {
    return await authorizeHost(user, { handle }, need)
  } catch (error) {
    if (error instanceof ActionError) notFound()
    throw error
  }
})
