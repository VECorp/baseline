import "server-only"

import { and, eq, isNull } from "drizzle-orm"

import { PlayerApprovedEmail, PlayerWaitingEmail } from "@/emails/approval-emails"
import { db } from "@/lib/db"
import { playerProfiles, user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { ActionError } from "@/server/errors"
import { activeAdmins, notify } from "./notify"

/**
 * An admin approves a player's card, so they can sign up for tournaments. The
 * player is told in the app and by email. Approving someone twice is a no-op.
 */
export async function approvePlayer(userId: string, approvedBy: string, now = new Date()) {
  const [approved] = await db
    .update(playerProfiles)
    .set({ approvedAt: now, approvedBy })
    .where(and(eq(playerProfiles.userId, userId), isNull(playerProfiles.approvedAt)))
    .returning({ fullName: playerProfiles.fullName })
  if (!approved) {
    const [existing] = await db
      .select({ approvedAt: playerProfiles.approvedAt })
      .from(playerProfiles)
      .where(eq(playerProfiles.userId, userId))
      .limit(1)
    if (!existing) throw new ActionError("This player hasn't created a profile yet.")
    return { alreadyApproved: true }
  }
  const [account] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1)
  await notify({
    userId,
    kind: "registration",
    title: "Your player card is approved",
    body: "You can now sign up for tournaments.",
    href: "/tournaments",
    email: account
      ? {
          to: account.email,
          subject: "Your Baseline player card is approved",
          react: PlayerApprovedEmail({
            name: approved.fullName,
            tournamentsUrl: `${env.APP_URL}/tournaments`,
            appUrl: env.APP_URL,
          }),
        }
      : null,
  })
  return { alreadyApproved: false }
}

/**
 * Takes a player's approval back: they can't sign up for new tournaments until
 * approved again. Tournaments they're already registered for are left alone.
 */
export async function revokeApproval(userId: string) {
  const updated = await db
    .update(playerProfiles)
    .set({ approvedAt: null, approvedBy: null })
    .where(eq(playerProfiles.userId, userId))
    .returning({ userId: playerProfiles.userId })
  if (!updated.length) throw new ActionError("This player hasn't created a profile yet.")
}

/** Tells the admins a new player finished their card and is waiting to be approved. */
export async function notifyAdminsOfWaitingPlayer(userId: string) {
  const [player] = await db
    .select({ fullName: playerProfiles.fullName, approvedAt: playerProfiles.approvedAt })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1)
  if (!player || player.approvedAt) return
  const href = `/admin/users/${userId}`
  for (const admin of await activeAdmins()) {
    await notify({
      userId: admin.id,
      kind: "admin",
      title: `${player.fullName} is waiting for approval`,
      body: "A new player finished their card.",
      href,
      email: {
        to: admin.email,
        subject: `${player.fullName} is waiting for approval`,
        react: PlayerWaitingEmail({ playerName: player.fullName, url: `${env.APP_URL}${href}`, appUrl: env.APP_URL }),
      },
    })
  }
}
