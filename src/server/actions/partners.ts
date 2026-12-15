"use server"

import { z } from "zod"

import { listingInput, requestInput } from "@/lib/partners/options"
import { userAction, verifiedAction } from "@/server/action"
import { answerPlayRequest, cancelPlayRequest, saveListing, sendPlayRequest } from "@/server/services/partners"

/** Lists the player for Find a partner, or updates (or hides) their listing. */
export const saveMyListing = verifiedAction(listingInput, async (input, { user }) => {
  await saveListing(user.id, input)
})

/** Asks a listed player to play. */
export const askToPlay = verifiedAction(requestInput, async ({ toUserId, when, message }, { user }) => {
  await sendPlayRequest({ fromUserId: user.id, toUserId, when, message, now: new Date() })
})

export const answerRequest = userAction(
  z.object({ id: z.uuid(), answer: z.enum(["accepted", "declined"]) }),
  async ({ id, answer }, { user }) => {
    await answerPlayRequest({ id, userId: user.id, answer, now: new Date() })
  }
)

export const cancelRequest = userAction(z.object({ id: z.uuid() }), async ({ id }, { user }) => {
  await cancelPlayRequest({ id, userId: user.id, now: new Date() })
})
