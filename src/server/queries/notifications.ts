import "server-only"

import { and, count, desc, eq, isNull } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { notifications, type NotificationKind } from "@/lib/db/schema"

export type NotificationView = {
  id: string
  kind: NotificationKind
  title: string
  body: string
  href: string | null
  readAt: Date | null
  createdAt: Date
}

/** A user's notifications, newest first. */
export async function listMyNotifications(userId: string, limit = 50): Promise<NotificationView[]> {
  await io()
  return db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit)
}

/** How many of a user's notifications they haven't seen. */
export async function countMyUnreadNotifications(userId: string) {
  await io()
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
  return row?.n ?? 0
}
