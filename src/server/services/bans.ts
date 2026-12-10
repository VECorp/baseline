import "server-only"

import { verifyPassword } from "better-auth/crypto"
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm"

import { BanAppealDecidedEmail, BanAppealEmail } from "@/emails/ban-emails"
import { db, type Executor } from "@/lib/db"
import { account, banAppeals, bans, rateLimit, session, user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { ActionError } from "@/server/errors"
import { notify } from "./notify"

/** A ban that's in force: not lifted, and not run out. */
const inForce = (now: Date) => and(isNull(bans.liftedAt), or(isNull(bans.expiresAt), gt(bans.expiresAt, now)))

/** The account's ban in force, if any. */
export async function activeBan(tx: Executor, userId: string, now = new Date()) {
  const [ban] = await tx
    .select()
    .from(bans)
    .where(and(eq(bans.userId, userId), inForce(now)))
    .orderBy(desc(bans.createdAt))
    .limit(1)
  return ban ?? null
}

/**
 * Bans an account (any ban in force is replaced): they're signed out everywhere, and sign-in
 * refuses them until it ends. The caller checks who may ban whom.
 */
export async function banAccount(
  tx: Executor,
  { userId, reason, expiresAt, by }: { userId: string; reason: string; expiresAt: Date | null; by: string },
  now = new Date()
) {
  await tx
    .update(bans)
    .set({ liftedAt: now, liftedBy: by })
    .where(and(eq(bans.userId, userId), inForce(now)))
  const [ban] = await tx.insert(bans).values({ userId, reason, expiresAt, bannedBy: by, createdAt: now }).returning()
  await tx.update(user).set({ banned: true, banReason: reason, banExpires: expiresAt }).where(eq(user.id, userId))
  await tx.delete(session).where(eq(session.userId, userId))
  return ban
}

/** Lifts an account's ban early. */
export async function liftBan(tx: Executor, { userId, by }: { userId: string; by: string }, now = new Date()) {
  await tx
    .update(bans)
    .set({ liftedAt: now, liftedBy: by })
    .where(and(eq(bans.userId, userId), inForce(now)))
  await tx.update(user).set({ banned: false, banReason: null, banExpires: null }).where(eq(user.id, userId))
}

/** Appeals: 5 tries per email every 15 minutes, so the password check can't be used to guess passwords. */
const APPEAL_TRIES = 5
const APPEAL_WINDOW_MS = 15 * 60_000

async function countAppealTry(email: string, now: number) {
  const key = `ban-appeal:${email}`
  const [row] = await db
    .insert(rateLimit)
    .values({ id: key, key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      // A new window starts once the last one is over.
      set: {
        count: sql`case when ${rateLimit.lastRequest} < ${now - APPEAL_WINDOW_MS} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: now,
      },
    })
    .returning({ count: rateLimit.count })
  if (row.count > APPEAL_TRIES) {
    throw new ActionError("Too many tries. Please wait 15 minutes and try again.")
  }
}

const NOT_BANNED_OR_WRONG = "That email and password don't match a banned account."

/**
 * A banned player asks for their ban to be lifted. They can't sign in, so they prove the account
 * is theirs with its password. One appeal per ban; super admins are told.
 */
export async function submitAppeal({ email, password, message }: { email: string; password: string; message: string }) {
  const address = email.trim().toLowerCase()
  await countAppealTry(address, Date.now())
  const [found] = await db
    .select({ id: user.id, name: user.name, hash: account.password })
    .from(user)
    .innerJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "credential")))
    .where(sql`lower(${user.email}) = ${address}`)
    .limit(1)
  if (!found?.hash || !(await verifyPassword({ hash: found.hash, password }))) {
    throw new ActionError(NOT_BANNED_OR_WRONG)
  }
  const ban = await activeBan(db, found.id)
  if (!ban) throw new ActionError("This account isn't banned. Sign in as usual.")

  const [appeal] = await db
    .insert(banAppeals)
    .values({ banId: ban.id, message })
    .onConflictDoNothing({ target: banAppeals.banId })
    .returning({ id: banAppeals.id })
  if (!appeal) throw new ActionError("You've already appealed this ban. You'll get an email when it's decided.")

  const superAdmins = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(eq(user.role, "superadmin"), or(isNull(user.banned), eq(user.banned, false))))
  const href = `/admin/users/${found.id}`
  for (const admin of superAdmins) {
    await notify({
      userId: admin.id,
      kind: "admin",
      title: `${found.name} appealed their ban`,
      body: message.length > 140 ? `${message.slice(0, 139)}…` : message,
      href,
      email: {
        to: admin.email,
        subject: `Ban appeal from ${found.name}`,
        react: BanAppealEmail({
          playerName: found.name,
          banReason: ban.reason,
          message,
          url: `${env.APP_URL}${href}`,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
  return { appealId: appeal.id }
}

/** The super admin accepts an appeal (the ban is lifted) or rejects it, with a reply the player is emailed. */
export async function decideAppeal(
  { appealId, accept, reply, by }: { appealId: string; accept: boolean; reply: string; by: string },
  now = new Date()
) {
  const decided = await db.transaction(async (tx) => {
    const [appeal] = await tx
      .select({ id: banAppeals.id, status: banAppeals.status, banId: banAppeals.banId, userId: bans.userId })
      .from(banAppeals)
      .innerJoin(bans, eq(bans.id, banAppeals.banId))
      .where(eq(banAppeals.id, appealId))
      .for("update")
      .limit(1)
    if (!appeal) throw new ActionError("That appeal doesn't exist anymore.")
    if (appeal.status !== "pending") throw new ActionError("That appeal was already decided.")
    await tx
      .update(banAppeals)
      .set({ status: accept ? "accepted" : "rejected", decidedAt: now, decidedBy: by, reply: reply || null })
      .where(eq(banAppeals.id, appeal.id))
    // Only lift the ban the appeal is about, if it's still the one in force.
    if (accept && (await activeBan(tx, appeal.userId, now))?.id === appeal.banId) {
      await liftBan(tx, { userId: appeal.userId, by }, now)
    }
    return appeal
  })

  const [player] = await db
    .select({ email: user.email, name: user.name })
    .from(user)
    .where(eq(user.id, decided.userId))
    .limit(1)
  if (player) {
    const subject = accept ? "Your Baseline ban was lifted" : "Your Baseline ban appeal was turned down"
    await notify({
      userId: decided.userId,
      kind: "admin",
      title: subject,
      body: reply || (accept ? "You can sign in again." : "Your ban stays in place."),
      href: accept ? "/me" : null,
      email: {
        to: player.email,
        subject,
        react: BanAppealDecidedEmail({
          name: player.name.trim().split(/\s+/)[0] || player.name,
          accepted: accept,
          reply: reply || null,
          signInUrl: `${env.APP_URL}/sign-in`,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
  return { accepted: accept }
}
