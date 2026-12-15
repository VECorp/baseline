import { sql } from "drizzle-orm"
import { index, pgTable, text } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamptz } from "./columns"

/** What a notification is about (picks its icon). */
export type NotificationKind =
  | "registration"
  | "payment"
  | "refund"
  | "tournament"
  | "bracket"
  | "admin"
  /** Running a host: team invites, brackets to review. */
  | "host"
  /** A host invited the player to a tournament. */
  | "invite"
  /** What Baseline decided about a report the player made. */
  | "report"
  /** Predictions: turned on, points given, a reward handed over. */
  | "predictions"
  /** Find a partner: someone asked to play, or said yes. */
  | "partners"

/**
 * What Baseline told a user, shown in their notifications. Everything a
 * player is emailed about their registrations lands here too.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text().$type<NotificationKind>().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    /** Where it leads in the app, e.g. /me/tournaments/friday-night-3v3. */
    href: text(),
    readAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index().on(t.userId, t.createdAt),
    index("notifications_unread_index")
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
  ]
)
