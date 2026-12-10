import { index, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamptz } from "./columns"

/**
 * Every ban an account has had (user.banned/banReason/banExpires hold the one in force,
 * which sign-in checks). A ban ends when it runs out (expiresAt), or early when the super
 * admin lifts it or accepts an appeal (liftedAt).
 */
export const bans = pgTable(
  "bans",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: text().notNull(),
    /** Null: until it's lifted. */
    expiresAt: timestamptz(),
    bannedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamptz().notNull().defaultNow(),
    liftedAt: timestamptz(),
    liftedBy: text().references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [index().on(t.userId, t.createdAt)]
)

export const appealStatus = pgEnum("appeal_status", ["pending", "accepted", "rejected"])

/** A banned player asking for their ban to be lifted: one appeal per ban. */
export const banAppeals = pgTable(
  "ban_appeals",
  {
    id: id(),
    banId: uuid()
      .notNull()
      .references(() => bans.id, { onDelete: "cascade" }),
    message: text().notNull(),
    status: appealStatus().notNull().default("pending"),
    createdAt: timestamptz().notNull().defaultNow(),
    decidedAt: timestamptz(),
    decidedBy: text().references(() => user.id, { onDelete: "set null" }),
    /** What the super admin told them. */
    reply: text(),
  },
  (t) => [uniqueIndex().on(t.banId), index().on(t.status)]
)
