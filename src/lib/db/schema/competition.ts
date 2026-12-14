import { sql } from "drizzle-orm"
import {
  check,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import type { ScoringFormat, Side } from "@/engine/tennis-score"
import type { MatchScore, PayoutStructureOverride, SideSourceJson } from "./json-types"
import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"
import { registrations, teams } from "./registrations"
import { games } from "./games"
import { bracketFormat, tournaments } from "./tournaments"

export const divisionStatus = pgEnum("division_status", ["draft", "published", "in_progress", "completed"])
export const entryKind = pgEnum("entry_kind", ["player", "team"])
export const entryStatus = pgEnum("entry_status", ["active", "withdrawn", "disqualified"])
export const matchBracket = pgEnum("match_bracket", ["W", "L", "GF", "P3", "RR"])
export const matchStatus = pgEnum("match_status", ["pending", "ready", "completed", "bye", "void"])
export const resultType = pgEnum("result_type", ["played", "walkover", "forfeit", "dq"])
export const payoutStatus = pgEnum("payout_status", ["owed", "paid", "needs_review", "void"])

/** One bracket. Every tournament has a single division; the table allows more. */
export const divisions = pgTable(
  "divisions",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    name: text().notNull(),
    sortOrder: integer().notNull().default(0),
    format: bracketFormat().notNull().default("single_elim"),
    thirdPlaceMatch: boolean().notNull().default(false),
    /** Seed for the tiered draw, so a bracket can be rebuilt exactly. */
    rngSeed: integer().notNull(),
    status: divisionStatus().notNull().default("draft"),
    /** Bumped on every change; stale editors are rejected. */
    revision: integer().notNull().default(0),
    bracketSize: integer().notNull().default(0),
    payoutOverride: jsonb().$type<PayoutStructureOverride>(),
    publishedAt: timestamptz(),
    completedAt: timestamptz(),
    ...timestamps,
  },
  (t) => [index().on(t.tournamentId)]
)

/** A competitor: one player, or a team of players. */
export const entries = pgTable(
  "entries",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    /** Null = in the tournament's unplaced pool (e.g. flagged, or removed from a bracket). */
    divisionId: uuid().references(() => divisions.id, { onDelete: "set null" }),
    kind: entryKind().notNull(),
    name: text().notNull(),
    /** The pre-made team this entry came from, if any. */
    teamId: uuid().references(() => teams.id, { onDelete: "set null" }),
    seed: integer(),
    strength: real(),
    status: entryStatus().notNull().default("active"),
    ...timestamps,
  },
  (t) => [index().on(t.tournamentId), index().on(t.divisionId)]
)

export const entryMembers = pgTable(
  "entry_members",
  {
    entryId: uuid()
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    registrationId: uuid().references(() => registrations.id, { onDelete: "set null" }),
    /** premade | solo_fill | admin */
    source: text().notNull(),
    strength: real(),
  },
  (t) => [
    primaryKey({ columns: [t.entryId, t.userId] }),
    uniqueIndex("entry_members_one_entry_per_tournament_idx").on(t.tournamentId, t.userId),
    index().on(t.userId),
  ]
)

/** Who sits in each first-round position of a division's bracket. */
export const bracketSlots = pgTable(
  "bracket_slots",
  {
    divisionId: uuid()
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    groupNo: integer().notNull().default(0),
    slot: integer().notNull(),
    entryId: uuid().references(() => entries.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.divisionId, t.groupNo, t.slot] }),
    uniqueIndex("bracket_slots_entry_idx")
      .on(t.divisionId, t.entryId)
      .where(sql`${t.entryId} is not null`),
  ]
)

export const matches = pgTable(
  "matches",
  {
    id: id(),
    divisionId: uuid()
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    /** Engine key, e.g. "W:2:1" (bracket:round:position). */
    key: text().notNull(),
    bracket: matchBracket().notNull(),
    round: integer().notNull(),
    position: integer().notNull(),
    sideA: jsonb().$type<SideSourceJson>().notNull(),
    sideB: jsonb().$type<SideSourceJson>().notNull(),
    // Recorded result (source of truth).
    resultType: resultType(),
    resultWinnerEntryId: uuid(),
    resultParticipants: uuid().array(),
    score: jsonb().$type<MatchScore>(),
    enteredBy: text().references(() => user.id, { onDelete: "set null" }),
    completedAt: timestamptz(),
    // Resolved state, written from the engine's resolve() after every change.
    entryAId: uuid().references(() => entries.id, { onDelete: "set null" }),
    entryBId: uuid().references(() => entries.id, { onDelete: "set null" }),
    status: matchStatus().notNull().default("pending"),
    winnerEntryId: uuid().references(() => entries.id, { onDelete: "set null" }),
    loserEntryId: uuid().references(() => entries.id, { onDelete: "set null" }),
    // Schedule.
    scheduledAt: timestamptz(),
    court: text(),
    /** Who keeps the live score. Without one, either side's players can. */
    umpireId: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.divisionId, t.key),
    index().on(t.divisionId, t.status),
    index().on(t.scheduledAt),
    index().on(t.umpireId),
  ]
)

/**
 * A match's live score: who won each point, in order (src/engine/tennis-score.ts
 * replays it into games, sets and who serves). Kept after the match, for its
 * set scores (6-4 3-6 [10-7]).
 */
export const liveScores = pgTable(
  "live_scores",
  {
    matchId: uuid()
      .primaryKey()
      .references(() => matches.id, { onDelete: "cascade" }),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    /** Who was side a and b when scoring started (a bracket change since then voids the score). */
    entryAId: uuid().notNull(),
    entryBId: uuid().notNull(),
    format: jsonb().$type<ScoringFormat>().notNull(),
    firstServer: text().$type<Side>().notNull(),
    points: jsonb().$type<Side[]>().notNull().default([]),
    /** Bumped on every change, so two scorers can't overwrite each other. */
    version: integer().notNull().default(0),
    startedBy: text().references(() => user.id, { onDelete: "set null" }),
    startedAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
    /** When the final point was won and the result recorded. */
    finishedAt: timestamptz(),
  },
  (t) => [index().on(t.tournamentId)]
)

/**
 * A free-points prediction on a match: who they picked, against whom, and how
 * many points. Settled from the match's result when read (src/engine/predictions.ts),
 * so a corrected result corrects every payout too.
 */
export const predictions = pgTable(
  "predictions",
  {
    id: id(),
    matchId: uuid()
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The entry picked to win, and the one it was playing then. */
    entryId: uuid().notNull(),
    opponentEntryId: uuid().notNull(),
    stake: integer().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index().on(t.matchId), index().on(t.userId), check("predictions_stake_check", sql`${t.stake} > 0`)]
)

/** Problems the engine found that need an admin decision. */
export const engineFlags = pgTable(
  "engine_flags",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    divisionId: uuid().references(() => divisions.id, { onDelete: "cascade" }),
    entryId: uuid().references(() => entries.id, { onDelete: "cascade" }),
    registrationId: uuid().references(() => registrations.id, { onDelete: "cascade" }),
    teamId: uuid().references(() => teams.id, { onDelete: "cascade" }),
    code: text().notNull(),
    message: text().notNull(),
    details: jsonb().$type<Record<string, unknown>>(),
    resolvedAt: timestamptz(),
    resolvedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("engine_flags_open_idx")
      .on(t.tournamentId)
      .where(sql`${t.resolvedAt} is null`),
  ]
)

/** Audit log of every bracket edit and result (including invalidated results). */
export const divisionEvents = pgTable(
  "division_events",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    divisionId: uuid().references(() => divisions.id, { onDelete: "cascade" }),
    revision: integer().notNull(),
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    kind: text().notNull(),
    summary: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [index().on(t.tournamentId, t.createdAt)]
)

// ---------------------------------------------------------------------------
// Derived tables: rebuilt in the same transaction whenever results change.
// ---------------------------------------------------------------------------

export const placements = pgTable(
  "placements",
  {
    divisionId: uuid()
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    entryId: uuid()
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    placeFrom: integer().notNull(),
    placeTo: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.divisionId, t.entryId] })]
)

export const payouts = pgTable(
  "payouts",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    divisionId: uuid()
      .notNull()
      .references(() => divisions.id, { onDelete: "cascade" }),
    entryId: uuid()
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    placeFrom: integer().notNull(),
    placeTo: integer().notNull(),
    amountCents: integer().notNull(),
    status: payoutStatus().notNull().default("owed"),
    paidAt: timestamptz(),
    paidBy: text().references(() => user.id, { onDelete: "set null" }),
    note: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("payouts_active_entry_idx")
      .on(t.divisionId, t.entryId)
      .where(sql`${t.status} <> 'void'`),
    index().on(t.tournamentId),
  ]
)

/** One row per player per decided match. Powers stats, head-to-head and leaderboards. */
export const matchParticipants = pgTable(
  "match_participants",
  {
    matchId: uuid()
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    entryId: uuid().notNull(),
    opponentEntryId: uuid().notNull(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    won: boolean().notNull(),
    resultType: resultType().notNull(),
    /** Games won and lost in the series, when a score was entered. */
    pointsFor: integer(),
    pointsAgainst: integer(),
    completedAt: timestamptz().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.userId] }),
    index().on(t.userId, t.gameId, t.completedAt),
    index().on(t.opponentEntryId),
    index().on(t.entryId),
  ]
)

/**
 * The Baseline Rating per player (Glicko-2 on a 1-16 scale), replayed from
 * match history (derived; see src/engine/rating.ts). Players who haven't
 * played a rated match yet have no row: their rating is where their profile
 * starts them.
 */
export const playerRatings = pgTable(
  "player_ratings",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    rating: real().notNull(),
    /** One standard deviation of doubt, in rating points; it shrinks as they play. */
    deviation: real().notNull(),
    volatility: real().notNull(),
    ratedMatches: integer().notNull().default(0),
    wins: integer().notNull().default(0),
    losses: integer().notNull().default(0),
    lastPlayedAt: timestamptz(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.gameId] })]
)
