import "server-only"

import { and, eq, inArray, isNull, or } from "drizzle-orm"

import { ADMIN_ROLES } from "@/lib/roles"
import { db } from "@/lib/db"
import { notifications, user, type NotificationKind } from "@/lib/db/schema"
import { sendEmailSafely, type EmailMessage } from "@/lib/email/send"

export type Notice = {
  userId: string
  kind: NotificationKind
  title: string
  body: string
  /** Where it leads in the app, e.g. /me/tournaments/friday-night-3v3. */
  href: string | null
  /** The same news by email; null for the app only. */
  email: EmailMessage | null
}

/**
 * Tells a user something, in their notifications on Baseline and by email.
 * Like sending email, it never fails the caller: the work it reports on is
 * already done.
 */
export async function notify(notice: Notice) {
  try {
    await db.insert(notifications).values({
      userId: notice.userId,
      kind: notice.kind,
      title: notice.title,
      body: notice.body,
      href: notice.href,
    })
  } catch (error) {
    console.error(`[notify] Couldn't save "${notice.title}" for ${notice.userId}`, error)
  }
  if (notice.email) await sendEmailSafely(notice.email)
}

/** Every admin who isn't banned (they run Baseline's own tournaments). */
export async function activeAdmins() {
  return db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(and(inArray(user.role, ADMIN_ROLES), or(isNull(user.banned), eq(user.banned, false))))
}
