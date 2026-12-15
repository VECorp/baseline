import { sql } from "drizzle-orm"
import { boolean, check, index, integer, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"

/**
 * Who may make predictions. Admins add people by hand; it's free, and nothing
 * anyone pays for (an entry fee, a membership) may unlock it, because points
 * can be traded for rewards.
 */
export const predictionMembers = pgTable("prediction_members", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  addedBy: text().references(() => user.id, { onDelete: "set null" }),
  addedAt: timestamptz().notNull().defaultNow(),
  /** Set when an admin turns them off; their points and picks are kept. */
  removedAt: timestamptz(),
})

/** Points an admin gave someone (or took back, when negative). The only way points are made. */
export const pointGrants = pgTable(
  "point_grants",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    amount: integer().notNull(),
    note: text(),
    grantedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), check("point_grants_amount_check", sql`${t.amount} <> 0`)]
)

/** Something points can be traded for: merch, a free tournament entry. */
export const rewards = pgTable(
  "rewards",
  {
    id: id(),
    name: text().notNull(),
    description: text(),
    cost: integer().notNull(),
    /** How many are left; null = no limit. */
    stock: integer(),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [check("rewards_cost_check", sql`${t.cost} > 0`), check("rewards_stock_check", sql`${t.stock} >= 0`)]
)

export const redemptionStatus = pgEnum("redemption_status", ["requested", "fulfilled", "canceled"])

/** Someone traded points for a reward; an admin hands it over (or cancels it, giving the points back). */
export const rewardRedemptions = pgTable(
  "reward_redemptions",
  {
    id: id(),
    rewardId: uuid().references(() => rewards.id, { onDelete: "set null" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The reward's name and cost when it was requested. */
    rewardName: text().notNull(),
    cost: integer().notNull(),
    /** What the member asked for, e.g. a shirt size or which tournament. */
    note: text(),
    status: redemptionStatus().notNull().default("requested"),
    decidedBy: text().references(() => user.id, { onDelete: "set null" }),
    decidedAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index().on(t.userId), index().on(t.status)]
)
