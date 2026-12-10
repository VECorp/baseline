import { sql } from "drizzle-orm"
import { boolean, index, pgEnum, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"

/** Paused: by strikes, until an admin reviews them. Suspended: by an admin. Neither can create or publish. */
export const hostStatus = pgEnum("host_status", ["active", "paused", "suspended"])
/**
 * Owners edit the page and manage members; co-hosts run tournaments; scorekeepers
 * only enter and correct results.
 */
export const hostRole = pgEnum("host_role", ["owner", "cohost", "scorekeeper"])

/**
 * Who runs a tournament: a page with a team behind it. Baseline's own host is
 * the official one, run by admins through their admin role (not as members).
 */
export const hosts = pgTable(
  "hosts",
  {
    id: id(),
    /** Public URL handle: /hosts/{handle}. */
    handle: text().notNull(),
    name: text().notNull(),
    bio: text(),
    avatarUrl: text(),
    avatarKey: text(),
    bannerUrl: text(),
    bannerKey: text(),
    /** Admins vouch for verified hosts (a badge), and they can host while hosting is closed. */
    verified: boolean().notNull().default(false),
    /** Baseline's own host. There's exactly one. */
    official: boolean().notNull().default(false),
    status: hostStatus().notNull().default("active"),
    /** Why it was paused or suspended, and when. */
    statusReason: text(),
    statusChangedAt: timestamptz(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("hosts_handle_idx").on(sql`lower(${t.handle})`),
    uniqueIndex("hosts_official_idx")
      .on(t.official)
      .where(sql`${t.official}`),
  ]
)

/** A host's team. Members count once they accept the invite. */
export const hostMembers = pgTable(
  "host_members",
  {
    hostId: uuid()
      .notNull()
      .references(() => hosts.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: hostRole().notNull(),
    acceptedAt: timestamptz(),
    invitedBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.hostId, t.userId] }), index().on(t.userId)]
)

/** Players following a host (shown in their side rail). */
export const hostFollows = pgTable(
  "host_follows",
  {
    hostId: uuid()
      .notNull()
      .references(() => hosts.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.hostId, t.userId] }), index().on(t.userId)]
)
