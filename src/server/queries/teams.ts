import "server-only"

import { and, asc, eq, inArray } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { playerProfiles, registrations, teams } from "@/lib/db/schema"
import { unclaimedPrepaidSeats } from "@/server/services/registration"
import { activeRegistration } from "@/server/services/tournaments"
import { getPublicTournamentById } from "./tournaments"

export type TeamMember = {
  userId: string
  fullName: string
  handle: string | null
  photoUrl: string | null
  status: "pending" | "confirmed"
  isCaptain: boolean
}

export async function getTeamMembers(teamId: string, captainUserId: string): Promise<TeamMember[]> {
  const now = new Date()
  const rows = await db
    .select({
      userId: registrations.userId,
      status: registrations.status,
      fullName: playerProfiles.fullName,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(registrations)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, registrations.userId))
    .where(and(eq(registrations.teamId, teamId), activeRegistration(now)))
    .orderBy(asc(registrations.createdAt))
  return rows
    .map((r) => ({ ...r, status: r.status as "pending" | "confirmed", isCaptain: r.userId === captainUserId }))
    .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain))
}

/** Everything the /join/[code] page needs. */
export async function getTeamInvite(code: string) {
  await io()
  const [team] = await db.select().from(teams).where(eq(teams.inviteCode, code)).limit(1)
  if (!team) return null
  const [tournament, members, prepaid, [captainConfirmed]] = await Promise.all([
    getPublicTournamentById(team.tournamentId),
    getTeamMembers(team.id, team.captainUserId),
    unclaimedPrepaidSeats(db, team.id),
    db
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.teamId, team.id),
          eq(registrations.userId, team.captainUserId),
          inArray(registrations.status, ["confirmed"])
        )
      )
      .limit(1),
  ])
  if (!tournament) return null
  return { team, tournament, members, prepaidUnclaimed: prepaid.unclaimed, captainConfirmed: Boolean(captainConfirmed) }
}
