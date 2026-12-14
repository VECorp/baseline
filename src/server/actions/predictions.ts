"use server"

import { z } from "zod"

import { MAX_STAKE_PER_MATCH, MIN_STAKE } from "@/engine/predictions"
import { verifiedAction } from "@/server/action"
import { getMyPoints } from "@/server/queries/predictions"
import { placePrediction } from "@/server/services/predictions"

/** Puts free points on a player to win a match. */
export const predict = verifiedAction(
  z.object({
    matchId: z.uuid(),
    entryId: z.uuid(),
    stake: z.number().int().min(MIN_STAKE).max(MAX_STAKE_PER_MATCH),
  }),
  async ({ matchId, entryId, stake }, { user }) => {
    await placePrediction({ userId: user.id, matchId, entryId, stake, now: new Date() })
    return getMyPoints(user.id)
  }
)
