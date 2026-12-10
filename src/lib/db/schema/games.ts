import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import type { MatchmakingConfig } from "@/lib/game/config"
import { id, timestamps } from "./columns"

/**
 * The game Baseline runs tournaments in: Tennis, the only row. Its
 * formats, court surfaces, ratings and hands live in the tables below, so admins can
 * tune them without a deploy.
 */
export const games = pgTable(
  "games",
  {
    id: id(),
    slug: text().notNull(),
    name: text().notNull(),
    matchmaking: jsonb().$type<MatchmakingConfig>().notNull(),
    /** Roles shown on the player card editor, e.g. Top or Jungle. */
    positions: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    minAge: integer().notNull().default(13),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.slug), uniqueIndex("games_name_lower_idx").on(sql`lower(${t.name})`)]
)

export const gameFormats = pgTable(
  "game_formats",
  {
    id: id(),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    name: text().notNull(),
    teamSize: integer().notNull(),
    /** Team formats: players may sign up alone and get placed on a balanced team. */
    allowSolo: boolean().notNull().default(true),
    /** Team formats: a captain may register a pre-made team. */
    allowTeams: boolean().notNull().default(true),
    active: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("game_formats_game_name_idx").on(t.gameId, sql`lower(${t.name})`),
    check("game_formats_team_size_check", sql`${t.teamSize} between 1 and 20`),
  ]
)

/**
 * Ways to play beyond team size: the court surface (Hard, Clay or Grass). A tournament in a
 * format that has modes picks one.
 */
export const gameModes = pgTable(
  "game_modes",
  {
    id: id(),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** One line for players, e.g. "All random champions on Howling Abyss". */
    description: text(),
    active: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("game_modes_game_name_idx").on(t.gameId, sql`lower(${t.name})`)]
)

/** The formats each mode is played in, e.g. Grass only in Singles. Same game as the mode. */
export const gameModeFormats = pgTable(
  "game_mode_formats",
  {
    modeId: uuid()
      .notNull()
      .references(() => gameModes.id, { onDelete: "cascade" }),
    formatId: uuid()
      .notNull()
      .references(() => gameFormats.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.modeId, t.formatId] }), index().on(t.formatId)]
)

/** Ordered NTRP ratings (rank 0 = lowest), e.g. 2.5 to 5.0+. */
export const skillLevels = pgTable(
  "skill_levels",
  {
    id: id(),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    label: text().notNull(),
    rank: integer().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("skill_levels_game_label_idx").on(t.gameId, sql`lower(${t.label})`)]
)
