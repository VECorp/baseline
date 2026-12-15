import "server-only"

import { and, eq, sql } from "drizzle-orm"

import { db } from "@/lib/db"
import { pointGrants, predictionMembers, rewardRedemptions, rewards, user } from "@/lib/db/schema"
import { ActionError } from "@/server/errors"
import { activeAdmins, notify } from "./notify"
import { isPredictionMember, lockPoints, NOT_A_MEMBER, pointsFor } from "./predictions"

const points = (n: number) => `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "point" : "points"}`

/** Turns predictions on for someone, with points to start (or back on, keeping what they had). */
export async function addPredictionMember(params: {
  userId: string
  adminId: string
  grant: number
  note: string | null
  now: Date
}) {
  const { userId, adminId, grant, note, now } = params
  await db.transaction(async (tx) => {
    const [account] = await tx.select({ id: user.id }).from(user).where(eq(user.id, userId))
    if (!account) throw new ActionError("That person doesn't have an account.")
    if (await isPredictionMember(tx, userId)) throw new ActionError("They can already make predictions.")
    await tx
      .insert(predictionMembers)
      .values({ userId, addedBy: adminId, addedAt: now })
      .onConflictDoUpdate({
        target: predictionMembers.userId,
        set: { addedBy: adminId, addedAt: now, removedAt: null },
      })
    if (grant) await tx.insert(pointGrants).values({ userId, amount: grant, note, grantedBy: adminId, createdAt: now })
  })
  await notify({
    userId,
    kind: "predictions",
    title: "You can make predictions",
    body: grant ? `You have ${points(grant)} to pick match winners with.` : "Pick match winners with your points.",
    href: "/predict",
    email: null,
  })
}

/** Turns predictions off for someone. Their points and picks are kept, in case they're added back. */
export async function removePredictionMember(userId: string, now: Date) {
  const removed = await db
    .update(predictionMembers)
    .set({ removedAt: now })
    .where(and(eq(predictionMembers.userId, userId), sql`${predictionMembers.removedAt} is null`))
    .returning({ userId: predictionMembers.userId })
  if (!removed.length) throw new ActionError("They weren't making predictions.")
}

/** Gives a member points (or takes some back with a negative amount, never below zero). */
export async function grantPoints(params: {
  userId: string
  amount: number
  note: string | null
  adminId: string
  now: Date
}) {
  const { userId, amount, note, adminId, now } = params
  if (!Number.isInteger(amount) || amount === 0) throw new ActionError("Enter a number of points.")
  await db.transaction(async (tx) => {
    await lockPoints(tx, userId)
    if (!(await isPredictionMember(tx, userId))) throw new ActionError("Add them as a member first.")
    if (amount < 0) {
      const { balance } = await pointsFor(tx, userId)
      if (balance + amount < 0) throw new ActionError(`They only have ${points(balance)}.`)
    }
    await tx.insert(pointGrants).values({ userId, amount, note, grantedBy: adminId, createdAt: now })
  })
  if (amount > 0) {
    await notify({
      userId,
      kind: "predictions",
      title: `You got ${points(amount)}`,
      body: note ?? "Use them to pick match winners or trade them for rewards.",
      href: "/predict",
      email: null,
    })
  }
}

export type RewardInput = {
  name: string
  description: string | null
  cost: number
  stock: number | null
  active: boolean
}

/** Adds a reward, or changes one. */
export async function saveReward(id: string | null, input: RewardInput) {
  if (!id) {
    const [row] = await db.insert(rewards).values(input).returning({ id: rewards.id })
    return row.id
  }
  const updated = await db.update(rewards).set(input).where(eq(rewards.id, id)).returning({ id: rewards.id })
  if (!updated.length) throw new ActionError("That reward doesn't exist anymore.")
  return id
}

/**
 * Trades a member's points for a reward. The points are held from now on;
 * an admin hands the reward over, or cancels and the points come back.
 */
export async function redeemReward(params: { userId: string; rewardId: string; note: string | null; now: Date }) {
  const { userId, rewardId, note, now } = params
  const redemption = await db.transaction(async (tx) => {
    await lockPoints(tx, userId)
    if (!(await isPredictionMember(tx, userId))) throw new ActionError(NOT_A_MEMBER)
    const [reward] = await tx.select().from(rewards).where(eq(rewards.id, rewardId)).for("update")
    if (!reward || !reward.active) throw new ActionError("That reward isn't available anymore.")
    if (reward.stock !== null && reward.stock <= 0) throw new ActionError("That reward is out of stock.")
    const { balance } = await pointsFor(tx, userId)
    if (balance < reward.cost)
      throw new ActionError(`You need ${points(reward.cost)} for this and have ${points(balance)}.`)
    if (reward.stock !== null)
      await tx
        .update(rewards)
        .set({ stock: reward.stock - 1 })
        .where(eq(rewards.id, rewardId))
    const [row] = await tx
      .insert(rewardRedemptions)
      .values({ rewardId, userId, rewardName: reward.name, cost: reward.cost, note, createdAt: now })
      .returning()
    return row
  })
  const [member] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId))
  for (const admin of await activeAdmins()) {
    await notify({
      userId: admin.id,
      kind: "admin",
      title: `${member?.name ?? "A member"} traded points for ${redemption.rewardName}`,
      body: note ? `Their note: ${note}` : "Hand it over, then mark it done.",
      href: "/admin/predictions?tab=rewards",
      email: null,
    })
  }
  return redemption
}

/** Marks a reward as handed over, or cancels it and gives the points (and the stock) back. */
export async function decideRedemption(params: {
  id: string
  status: "fulfilled" | "canceled"
  adminId: string
  now: Date
}) {
  const { id, status, adminId, now } = params
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(rewardRedemptions)
      .set({ status, decidedBy: adminId, decidedAt: now })
      .where(and(eq(rewardRedemptions.id, id), eq(rewardRedemptions.status, "requested")))
      .returning()
    if (!updated) throw new ActionError("Someone already took care of this one.")
    if (status === "canceled" && updated.rewardId) {
      await tx
        .update(rewards)
        .set({ stock: sql`${rewards.stock} + 1` })
        .where(and(eq(rewards.id, updated.rewardId), sql`${rewards.stock} is not null`))
    }
    return updated
  })
  await notify({
    userId: row.userId,
    kind: "predictions",
    title: status === "fulfilled" ? `${row.rewardName} is yours` : `${row.rewardName} was canceled`,
    body: status === "fulfilled" ? "An organizer marked it handed over." : `Your ${points(row.cost)} are back.`,
    href: "/predict?tab=rewards",
    email: null,
  })
}
