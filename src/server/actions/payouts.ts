"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { tournamentAction } from "@/server/action"
import { markPayoutOwed, markPayoutPaid, settlePayoutReview } from "@/server/services/payouts"

const note = z
  .string()
  .trim()
  .max(200)
  .transform((v) => v || null)

export const payPayout = tournamentAction(
  z.object({ payoutId: z.uuid(), note }),
  { key: "payoutId", need: "run" },
  async ({ payoutId, note }, { user, tournament }) => {
    await markPayoutPaid(tournament.id, payoutId, note, user.id, new Date())
    refresh()
    return { payoutId }
  }
)

export const unpayPayout = tournamentAction(
  z.object({ payoutId: z.uuid() }),
  { key: "payoutId", need: "run" },
  async ({ payoutId }, { tournament }) => {
    await markPayoutOwed(tournament.id, payoutId)
    refresh()
    return { payoutId }
  }
)

export const settlePayout = tournamentAction(
  z.object({ payoutId: z.uuid(), note: z.string().trim().min(3, "Say how it was settled").max(200) }),
  { key: "payoutId", need: "run" },
  async ({ payoutId, note }, { user, tournament }) => {
    const result = await settlePayoutReview(tournament.id, payoutId, note, user.id, new Date())
    refresh()
    return result
  }
)
