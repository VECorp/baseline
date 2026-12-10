import "server-only"

import { and, asc, count, eq, inArray } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { skillLevels, gameFormats, gameModeFormats, gameModes, games, tournaments } from "@/lib/db/schema"
import type { GameFormInput } from "@/lib/game/game-input"
import { GAME } from "@/lib/game/league-of-legends"
import { slugify } from "@/lib/slug"
import { UPCOMING_STATUSES } from "@/server/queries/tournaments"
import { requireAdmin } from "@/server/session"

/** League of Legends as players see it: active formats and modes, ranks and roles. */
export type Game = {
  id: string
  slug: string
  name: string
  minAge: number
  /** Roles players pick from, e.g. Top or Jungle. */
  positions: string[]
  /** Ranked tiers, lowest first. */
  skillLevels: { id: string; label: string; rank: number }[]
  /** Active formats. `slug` identifies one in page URLs; `upcoming` counts its open or live tournaments. */
  formats: { id: string; slug: string; name: string; teamSize: number; upcoming: number }[]
  /** Active game modes, with the active formats each is played in. */
  modes: { id: string; slug: string; name: string; description: string | null; formatIds: string[] }[]
  /** Open or live tournaments. */
  upcoming: number
}

/** The game row's id. Every database has it (see ensureBaseline). */
export async function getGameId(): Promise<string> {
  await io()
  const [row] = await db.select({ id: games.id }).from(games).where(eq(games.slug, GAME.slug)).limit(1)
  if (!row) throw new Error("League of Legends is missing: run pnpm db:seed")
  return row.id
}

export async function getGame(): Promise<Game> {
  await io()
  const [game] = await db
    .select({ id: games.id, slug: games.slug, name: games.name, minAge: games.minAge, positions: games.positions })
    .from(games)
    .where(eq(games.slug, GAME.slug))
    .limit(1)
  if (!game) throw new Error("League of Legends is missing: run pnpm db:seed")
  const [levels, formats, modes, modeFormats, upcoming] = await Promise.all([
    db
      .select({ id: skillLevels.id, label: skillLevels.label, rank: skillLevels.rank })
      .from(skillLevels)
      .where(eq(skillLevels.gameId, game.id))
      .orderBy(asc(skillLevels.rank)),
    db
      .select({ id: gameFormats.id, name: gameFormats.name, teamSize: gameFormats.teamSize })
      .from(gameFormats)
      .where(and(eq(gameFormats.gameId, game.id), eq(gameFormats.active, true)))
      .orderBy(asc(gameFormats.sortOrder)),
    db
      .select({ id: gameModes.id, name: gameModes.name, description: gameModes.description })
      .from(gameModes)
      .where(and(eq(gameModes.gameId, game.id), eq(gameModes.active, true)))
      .orderBy(asc(gameModes.sortOrder)),
    db
      .select({ modeId: gameModeFormats.modeId, formatId: gameModeFormats.formatId })
      .from(gameModeFormats)
      .innerJoin(gameModes, eq(gameModes.id, gameModeFormats.modeId))
      .where(eq(gameModes.gameId, game.id)),
    db
      .select({ formatId: tournaments.formatId, n: count() })
      .from(tournaments)
      .where(inArray(tournaments.status, UPCOMING_STATUSES))
      .groupBy(tournaments.formatId),
  ])
  return {
    ...game,
    skillLevels: levels,
    formats: formats.map(({ id, name, teamSize }) => ({
      id,
      slug: slugify(name),
      name,
      teamSize,
      upcoming: upcoming.find((u) => u.formatId === id)?.n ?? 0,
    })),
    modes: modes
      .map(({ id, name, description }) => ({
        id,
        slug: slugify(name),
        name,
        description,
        formatIds: formats
          .filter((f) => modeFormats.some((mf) => mf.modeId === id && mf.formatId === f.id))
          .map((f) => f.id),
      }))
      // A mode no active format is played in can't host anything right now.
      .filter((m) => m.formatIds.length > 0),
    upcoming: upcoming.reduce((sum, u) => sum + u.n, 0),
  }
}

/** The game's settings in the shape the admin form edits. */
export async function getGameFormValues(): Promise<GameFormInput & { id: string }> {
  await io()
  await requireAdmin()
  const [game] = await db.select().from(games).where(eq(games.slug, GAME.slug)).limit(1)
  if (!game) throw new Error("League of Legends is missing: run pnpm db:seed")
  const [formats, modes, modeFormats, levels] = await Promise.all([
    db.select().from(gameFormats).where(eq(gameFormats.gameId, game.id)).orderBy(asc(gameFormats.sortOrder)),
    db.select().from(gameModes).where(eq(gameModes.gameId, game.id)).orderBy(asc(gameModes.sortOrder)),
    db
      .select({ modeId: gameModeFormats.modeId, formatId: gameModeFormats.formatId })
      .from(gameModeFormats)
      .innerJoin(gameModes, eq(gameModes.id, gameModeFormats.modeId))
      .where(eq(gameModes.gameId, game.id)),
    db.select().from(skillLevels).where(eq(skillLevels.gameId, game.id)).orderBy(asc(skillLevels.rank)),
  ])
  // Saved formats are referenced by their id.
  const formatOrder = new Map(formats.map((f, index) => [f.id, index]))
  return {
    id: game.id,
    minAge: game.minAge,
    formats: formats.map((f) => ({
      id: f.id,
      key: f.id,
      name: f.name,
      teamSize: f.teamSize,
      allowSolo: f.allowSolo,
      allowTeams: f.allowTeams,
      active: f.active,
    })),
    modes: modes.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description ?? "",
      active: m.active,
      formatKeys: modeFormats
        .filter((mf) => mf.modeId === m.id)
        .map((mf) => mf.formatId)
        .sort((a, b) => (formatOrder.get(a) ?? 0) - (formatOrder.get(b) ?? 0)),
    })),
    skillLevels: levels.map((l) => ({ id: l.id, label: l.label })),
    matchmaking: game.matchmaking,
    positions: game.positions,
  }
}
