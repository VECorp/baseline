import { index, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"
import { hosts } from "./hosts"
import { tournaments } from "./tournaments"

// What hosts do and how they're held to it: invites they send, strikes they
// get, and reports players file about their tournaments.

/** A host invited a player to a tournament (players register themselves from the email's link). */
export const hostInvites = pgTable(
  "host_invites",
  {
    id: id(),
    hostId: uuid()
      .notNull()
      .references(() => hosts.id, { onDelete: "cascade" }),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    invitedUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sentBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  // The daily cap counts a host's invites by day.
  (t) => [uniqueIndex().on(t.tournamentId, t.invitedUserId), index().on(t.hostId, t.createdAt)]
)

/** No-show: nobody checked in. Upheld report: an admin agreed with a player's report. */
export const strikeKind = pgEnum("strike_kind", ["no_show", "upheld_report"])

/** Two strikes in 12 months (not voided) pause a host until an admin reviews them. */
export const hostStrikes = pgTable(
  "host_strikes",
  {
    id: id(),
    hostId: uuid()
      .notNull()
      .references(() => hosts.id, { onDelete: "cascade" }),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    kind: strikeKind().notNull(),
    note: text(),
    /** An admin can void a strike, e.g. after a real emergency. */
    voidedAt: timestamptz(),
    voidedBy: text().references(() => user.id, { onDelete: "set null" }),
    voidNote: text(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.tournamentId, t.kind), index().on(t.hostId, t.createdAt)]
)

export const reportReason = pgEnum("report_reason", ["didnt_happen", "host_no_show", "prize_not_delivered", "other"])
export const reportStatus = pgEnum("report_status", ["open", "dismissed", "upheld"])

/** A registered player reporting a tournament (one each), from its start until 14 days after. */
export const tournamentReports = pgTable(
  "tournament_reports",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    reporterId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: reportReason().notNull(),
    details: text(),
    status: reportStatus().notNull().default("open"),
    resolvedBy: text().references(() => user.id, { onDelete: "set null" }),
    resolvedAt: timestamptz(),
    resolutionNote: text(),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.tournamentId, t.reporterId), index().on(t.status, t.createdAt)]
)
