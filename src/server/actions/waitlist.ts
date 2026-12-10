"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { userAction, verifiedAction } from "@/server/action"
import { joinWaitlist, leaveWaitlist } from "@/server/services/waitlist"

/** Wait for a spot in a full tournament; the first person in line gets the next spot that opens. */
export const joinTournamentWaitlist = verifiedAction(
  z.object({ tournamentId: z.uuid() }),
  async ({ tournamentId }, { user }) => {
    const standing = await joinWaitlist({ userId: user.id }, tournamentId, new Date())
    refresh()
    return standing
  }
)

export const leaveTournamentWaitlist = userAction(
  z.object({ tournamentId: z.uuid() }),
  async ({ tournamentId }, { user }) => {
    await leaveWaitlist({ userId: user.id }, tournamentId, new Date())
    refresh()
    return { tournamentId }
  }
)
