import { sql } from "drizzle-orm"
import { boolean, index, integer, pgEnum, pgTable, real, text, uniqueIndex } from "drizzle-orm/pg-core"

import type { PlayType, Slot } from "@/lib/partners/options"
import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"

/**
 * A player who wants to be found for a hit: where (a ZIP code's centre, never
 * an address), how far they'll go, and when and what they want to play.
 */
export const partnerListings = pgTable(
  "partner_listings",
  {
    userId: text()
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    zip: text().notNull(),
    lat: real().notNull(),
    lng: real().notNull(),
    travelMiles: integer().notNull(),
    slots: text().array().$type<Slot[]>().notNull(),
    playTypes: text().array().$type<PlayType[]>().notNull(),
    note: text(),
    /** Off = hidden from the search, kept for later. */
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [index().on(t.active)]
)

export const playRequestStatus = pgEnum("play_request_status", ["requested", "accepted", "declined", "canceled"])

/** "Ask to play": once accepted, the two players see each other's email and phone. */
export const playRequests = pgTable(
  "play_requests",
  {
    id: id(),
    fromUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** When they'd like to play, in their words ("Saturday morning"). */
    when: text(),
    message: text(),
    status: playRequestStatus().notNull().default("requested"),
    respondedAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index().on(t.toUserId, t.status),
    index().on(t.fromUserId, t.status),
    // One open request between the same two people at a time.
    uniqueIndex("play_requests_open_pair_idx")
      .on(t.fromUserId, t.toUserId)
      .where(sql`${t.status} = 'requested'`),
  ]
)
