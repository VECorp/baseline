"use server"

import { and, eq, ilike, or, sql } from "drizzle-orm"
import { z } from "zod"

import { db } from "@/lib/db"
import { playerProfiles, user as users } from "@/lib/db/schema"
import { adminAction, verifiedAction } from "@/server/action"
import { containsPattern } from "@/server/queries/search"
import {
  addPredictionMember,
  decideRedemption,
  grantPoints,
  redeemReward,
  removePredictionMember,
  saveReward,
} from "@/server/services/prediction-club"

const note = z
  .string()
  .trim()
  .max(200)
  .transform((v) => v || null)

/** A member trades points for a reward. */
export const redeem = verifiedAction(
  z.object({ rewardId: z.uuid(), note: note.optional().default("") }),
  async ({ rewardId, note }, { user }) => {
    await redeemReward({ userId: user.id, rewardId, note, now: new Date() })
  }
)

/** People to add as prediction members, by name, handle or exact email. */
export const searchPredictionPeople = adminAction(z.object({ q: z.string().trim().max(80) }), async ({ q }) => {
  if (q.length < 2) return []
  const pattern = containsPattern(q)
  return db
    .select({
      userId: users.id,
      name: sql<string>`coalesce(${playerProfiles.fullName}, ${users.name})`,
      email: users.email,
      photoUrl: playerProfiles.photoUrl,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, users.id))
    .where(
      and(
        sql`coalesce(${users.banned}, false) = false`,
        or(
          ilike(playerProfiles.fullName, pattern),
          ilike(playerProfiles.handle, pattern),
          ilike(users.name, pattern),
          eq(users.email, q.toLowerCase())
        )
      )
    )
    .orderBy(sql`coalesce(${playerProfiles.fullName}, ${users.name})`)
    .limit(8)
})

export const addPredictionMemberAction = adminAction(
  z.object({ userId: z.string().min(1), grant: z.number().int().min(0).max(1_000_000), note }),
  async ({ userId, grant, note }, { user }) => {
    await addPredictionMember({ userId, adminId: user.id, grant, note, now: new Date() })
  }
)

export const removePredictionMemberAction = adminAction(z.object({ userId: z.string().min(1) }), async ({ userId }) => {
  await removePredictionMember(userId, new Date())
})

export const grantPointsAction = adminAction(
  z.object({
    userId: z.string().min(1),
    amount: z
      .number()
      .int()
      .min(-1_000_000)
      .max(1_000_000)
      .refine((n) => n !== 0, "Enter a number of points."),
    note,
  }),
  async ({ userId, amount, note }, { user }) => {
    await grantPoints({ userId, amount, note, adminId: user.id, now: new Date() })
  }
)

export const saveRewardAction = adminAction(
  z.object({
    id: z.uuid().nullable(),
    name: z.string().trim().min(1, "Give it a name.").max(80),
    description: z
      .string()
      .trim()
      .max(300)
      .transform((v) => v || null),
    cost: z.number().int().min(1, "It has to cost at least 1 point.").max(1_000_000),
    stock: z.number().int().min(0).max(100_000).nullable(),
    active: z.boolean(),
  }),
  async ({ id, ...input }) => saveReward(id, input)
)

export const decideRedemptionAction = adminAction(
  z.object({ id: z.uuid(), status: z.enum(["fulfilled", "canceled"]) }),
  async ({ id, status }, { user }) => {
    await decideRedemption({ id, status, adminId: user.id, now: new Date() })
  }
)
