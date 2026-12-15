import "server-only"

import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { playerProfiles, pointGrants, predictionMembers, rewardRedemptions, rewards, user } from "@/lib/db/schema"
import type { RedemptionView, RewardView } from "@/lib/predictions/view"
import { pointsFor } from "@/server/services/predictions"
import { requireAdmin } from "@/server/session"

const rewardColumns = {
  id: rewards.id,
  name: rewards.name,
  description: rewards.description,
  cost: rewards.cost,
  stock: rewards.stock,
  active: rewards.active,
}

/** Rewards members can trade points for, cheapest first. */
export async function getActiveRewards(): Promise<RewardView[]> {
  await io()
  return db
    .select(rewardColumns)
    .from(rewards)
    .where(eq(rewards.active, true))
    .orderBy(asc(rewards.cost), asc(rewards.name))
}

/** Someone's reward requests, newest first. */
export async function getMyRedemptions(userId: string): Promise<RedemptionView[]> {
  await io()
  const rows = await db
    .select()
    .from(rewardRedemptions)
    .where(eq(rewardRedemptions.userId, userId))
    .orderBy(desc(rewardRedemptions.createdAt))
    .limit(50)
  return rows.map((r) => ({
    id: r.id,
    rewardName: r.rewardName,
    cost: r.cost,
    note: r.note,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    member: null,
  }))
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export type MemberRow = {
  userId: string
  name: string
  email: string
  handle: string | null
  photoUrl: string | null
  addedAt: string
  balance: number
  inPlay: number
  granted: number
}

/** Everyone who can make predictions, with their points. */
export async function getPredictionMembers(): Promise<MemberRow[]> {
  await requireAdmin()
  const rows = await db
    .select({
      userId: predictionMembers.userId,
      addedAt: predictionMembers.addedAt,
      name: user.name,
      email: user.email,
      fullName: playerProfiles.fullName,
      handle: playerProfiles.handle,
      photoUrl: playerProfiles.photoUrl,
      granted:
        sql<number>`(select coalesce(sum(${pointGrants.amount}), 0) from ${pointGrants} where ${pointGrants.userId} = ${predictionMembers.userId})`.mapWith(
          Number
        ),
    })
    .from(predictionMembers)
    .innerJoin(user, eq(user.id, predictionMembers.userId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, predictionMembers.userId))
    .where(isNull(predictionMembers.removedAt))
    .orderBy(asc(sql`coalesce(${playerProfiles.fullName}, ${user.name})`))
  // A local league has dozens of members, so working out each balance is fine.
  return Promise.all(
    rows.map(async (r) => {
      const { balance, inPlay } = await pointsFor(db, r.userId)
      return {
        userId: r.userId,
        name: r.fullName ?? r.name,
        email: r.email,
        handle: r.handle,
        photoUrl: r.photoUrl,
        addedAt: r.addedAt.toISOString(),
        balance,
        inPlay,
        granted: r.granted,
      }
    })
  )
}

/** Every reward, active ones first. */
export async function getAllRewards(): Promise<RewardView[]> {
  await requireAdmin()
  return db.select(rewardColumns).from(rewards).orderBy(desc(rewards.active), asc(rewards.cost), asc(rewards.name))
}

/** Reward requests: the ones to hand over first, then the latest decided. */
export async function getRedemptions(): Promise<RedemptionView[]> {
  await requireAdmin()
  const rows = await db
    .select({
      r: rewardRedemptions,
      name: user.name,
      fullName: playerProfiles.fullName,
      email: user.email,
    })
    .from(rewardRedemptions)
    .innerJoin(user, eq(user.id, rewardRedemptions.userId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, rewardRedemptions.userId))
    .orderBy(sql`${rewardRedemptions.status} = 'requested' desc`, desc(rewardRedemptions.createdAt))
    .limit(100)
  return rows.map(({ r, name, fullName, email }) => ({
    id: r.id,
    rewardName: r.rewardName,
    cost: r.cost,
    note: r.note,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    member: { name: fullName ?? name, email },
  }))
}

/** Reward requests waiting to be handed over (for the admin sidebar). */
export async function countRewardRequests() {
  await requireAdmin()
  const [row] = await db
    .select({ n: count() })
    .from(rewardRedemptions)
    .where(and(eq(rewardRedemptions.status, "requested")))
  return row.n
}
