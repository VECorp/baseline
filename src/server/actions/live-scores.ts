"use server"

import { and, eq, ilike, or, sql } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/lib/db"
import { playerProfiles, user as users } from "@/lib/db/schema"
import { containsPattern } from "@/server/queries/search"
import { tournamentAction, userAction } from "@/server/action"
import { ActionError } from "@/server/errors"
import { getLiveMatch } from "@/server/queries/live-scores"
import { changeLiveScore, scorerRole, setMatchUmpire, startLiveScore } from "@/server/services/live-scores"
import type { SessionUser } from "@/server/session"

const side = z.enum(["a", "b"])

async function requireScorer(user: SessionUser, matchId: string) {
  const role = await scorerRole(user, matchId)
  if (!role) throw new ActionError("Only this match's umpire can keep its score.")
  return role
}

async function view(matchId: string) {
  const match = await getLiveMatch(matchId)
  if (!match) throw new ActionError("That match doesn't exist anymore.")
  return match
}

export const startScoring = userAction(
  z.object({ matchId: z.uuid(), firstServer: side }),
  async ({ matchId, firstServer }, { user }) => {
    await requireScorer(user, matchId)
    await startLiveScore({ matchId, firstServer, actorId: user.id, now: new Date() })
    return view(matchId)
  }
)

export const scorePoint = userAction(
  z.object({ matchId: z.uuid(), point: side, pointsPlayed: z.number().int().min(0).max(2000) }),
  async ({ matchId, point, pointsPlayed }, { user }) => {
    await requireScorer(user, matchId)
    await changeLiveScore({ matchId, change: { point }, pointsPlayed, actorId: user.id, now: new Date() })
    return view(matchId)
  }
)

export const undoPoint = userAction(
  z.object({ matchId: z.uuid(), pointsPlayed: z.number().int().min(1).max(2000) }),
  async ({ matchId, pointsPlayed }, { user }) => {
    await requireScorer(user, matchId)
    await changeLiveScore({ matchId, change: { undo: true }, pointsPlayed, actorId: user.id, now: new Date() })
    return view(matchId)
  }
)

/** The latest score, for a scorer whose screen fell behind. */
export const reloadScore = userAction(z.object({ matchId: z.uuid() }), async ({ matchId }, { user }) => {
  await requireScorer(user, matchId)
  return view(matchId)
})

export const assignUmpire = tournamentAction(
  z.object({ matchId: z.uuid(), userId: z.string().min(1).max(64).nullable() }),
  { key: "matchId", need: "score" },
  async ({ matchId, userId }) => {
    if (userId) {
      const [found] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId))
      if (!found) throw new ActionError("That person doesn't have an account.")
    }
    await setMatchUmpire(matchId, userId)
    return view(matchId)
  }
)

/** People to pick as an umpire, by name or player handle (or their exact email). */
export const searchUmpires = tournamentAction(
  z.object({ matchId: z.uuid(), q: z.string().trim().max(80) }),
  { key: "matchId", need: "score" },
  async ({ q }) => {
    if (q.length < 2) return []
    const pattern = containsPattern(q)
    return db
      .select({
        userId: playerProfiles.userId,
        fullName: playerProfiles.fullName,
        handle: playerProfiles.handle,
        photoUrl: playerProfiles.photoUrl,
      })
      .from(playerProfiles)
      .innerJoin(users, eq(users.id, playerProfiles.userId))
      .where(
        and(
          sql`coalesce(${users.banned}, false) = false`,
          or(
            ilike(playerProfiles.fullName, pattern),
            ilike(playerProfiles.handle, pattern),
            eq(users.email, q.toLowerCase())
          )
        )
      )
      .orderBy(playerProfiles.fullName)
      .limit(8)
  }
)
