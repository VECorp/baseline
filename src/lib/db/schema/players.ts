import { sql } from "drizzle-orm"
import {
  boolean,
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
  index,
} from "drizzle-orm/pg-core"

import { user } from "./auth"
import { timestamps, timestamptz } from "./columns"
import { skillLevels, games } from "./games"

export const cardTheme = pgEnum("card_theme", ["classic", "gold", "hardwood", "ice", "neon", "turf"])

export const playerProfiles = pgTable(
  "player_profiles",
  {
    userId: text()
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Public URL handle, lowercase: /players/{handle} */
    handle: text().notNull(),
    fullName: text().notNull(),
    birthDate: date({ mode: "string" }).notNull(),
    photoUrl: text(),
    /** Storage key of the current photo, used to delete it when replaced. */
    photoKey: text(),
    /** Private: only visible to the player and admins. */
    phone: text(),
    hometown: text(),
    /** Card nickname or tagline, e.g. "The Wall". */
    nickname: text(),
    bio: text(),
    cardTheme: cardTheme().notNull().default("classic"),
    /** Set once basics, photo and their League of Legends details are complete. */
    completedAt: timestamptz(),
    ...timestamps,
  },
  (t) => [uniqueIndex("player_profiles_handle_idx").on(sql`lower(${t.handle})`)]
)

export const playerGames = pgTable(
  "player_games",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    /** Year they started playing; experience is derived from it. */
    debutYear: integer().notNull(),
    skillLevelId: uuid()
      .notNull()
      .references(() => skillLevels.id, { onDelete: "restrict" }),
    /** An admin corrected the skill level; the player can no longer change it. */
    skillSetByAdmin: boolean().notNull().default(false),
    /** Main role, e.g. "Jungle". */
    position: text(),
    /**
     * Their Riot ID, "GameName#TAG", so hosts can invite them to lobbies. One Baseline
     * player per Riot ID. Null for players who joined before it was asked for.
     */
    riotId: text(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.gameId] }),
    index().on(t.gameId),
    uniqueIndex("player_games_riot_id_idx").on(sql`lower(${t.riotId})`),
  ]
)

/** One of a player's most-played champions, by mastery (from Riot). */
export type RiotChampion = {
  /** Riot's numeric champion ID. */
  id: number
  /** Data Dragon key, for the icon, e.g. "MonkeyKing". */
  key: string
  /** Display name, e.g. "Wukong". */
  name: string
  points: number
  level: number
}

/**
 * What Riot's API says about a player's account (see src/server/riot): refreshed
 * when they save their Riot ID, when their profile is viewed and it's stale, and
 * daily. Their Solo/Duo rank, when they have one, sets their Baseline rank.
 */
export const riotProfiles = pgTable("riot_profiles", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** The Riot ID this was fetched for; a different one on player_games means it's out of date. */
  riotId: text().notNull(),
  /** Null when Riot has no account with that Riot ID. */
  puuid: text(),
  /** Their League server, e.g. "na1" or "kr". */
  platform: text(),
  /** Solo/Duo: "EMERALD", "III", LP and this season's ranked games. Null when unranked. */
  soloTier: text(),
  soloDivision: text(),
  soloLp: integer(),
  soloWins: integer(),
  soloLosses: integer(),
  /** Their top champions by mastery, most first. */
  topChampions: jsonb().$type<RiotChampion[]>().notNull().default([]),
  /** Champion icons come from this Data Dragon version. */
  ddragonVersion: text(),
  syncedAt: timestamptz().notNull(),
})
