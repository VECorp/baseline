import { sql } from "drizzle-orm"
import {
  boolean,
  date,
  integer,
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
    /** Set once basics, photo and their tennis details are complete. */
    completedAt: timestamptz(),
    /** An admin approved this player; until then they have a card but can't sign up for tournaments. */
    approvedAt: timestamptz(),
    /** The admin who approved them. Null when approved automatically (e.g. an admin's own card). */
    approvedBy: text().references(() => user.id, { onDelete: "set null" }),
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
    /** Which hand they play with, e.g. "Right-handed" (one of the game's `positions`). */
    position: text(),
    /** "One-handed" or "Two-handed" (see BACKHANDS). */
    backhand: text(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.gameId] }),
    index().on(t.gameId),
  ]
)
