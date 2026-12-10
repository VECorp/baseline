"use server"

import { and, eq, isNull } from "drizzle-orm"
import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { notifications } from "@/lib/db/schema"
import { userAction } from "@/server/action"

/** Marks all of the user's notifications seen (they opened the list). */
export const markNotificationsRead = userAction(z.object({}), async (_, { user }) => {
  const read = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)))
    .returning({ id: notifications.id })
  if (read.length) refresh()
  return { read: read.length }
})
