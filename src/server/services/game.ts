import "server-only"

import { count, eq, inArray } from "drizzle-orm"

import type { Executor } from "@/lib/db"
import { playerGames, skillLevels, gameFormats, gameModeFormats, gameModes, games, tournaments } from "@/lib/db/schema"
import type { GameInput } from "@/lib/game/game-input"
import { GAME, LEAGUE_OF_LEGENDS } from "@/lib/game/league-of-legends"
import { ActionError, NOT_FOUND } from "@/server/errors"

/** The game's id, adding League of Legends the first time it's needed (see ensureBaseline). */
export async function ensureGame(tx: Executor): Promise<string> {
  const find = () => tx.select({ id: games.id }).from(games).where(eq(games.slug, GAME.slug)).limit(1)
  const [existing] = await find()
  if (existing) return existing.id
  const { matchmaking, positions, minAge } = LEAGUE_OF_LEGENDS
  const [created] = await tx
    .insert(games)
    .values({ ...GAME, matchmaking, positions, minAge })
    .onConflictDoNothing()
    .returning({ id: games.id })
  if (!created) return (await find())[0].id
  await saveGame(tx, created.id, LEAGUE_OF_LEGENDS)
  return created.id
}

/**
 * Saves the game's settings with its formats, game modes and ranks. Formats
 * and modes used by tournaments are deactivated instead of deleted; ranks
 * players hold can't be removed.
 */
export async function saveGame(tx: Executor, gameId: string, input: GameInput): Promise<void> {
  const updated = await tx
    .update(games)
    .set({ minAge: input.minAge, matchmaking: input.matchmaking, positions: input.positions })
    .where(eq(games.id, gameId))
    .returning({ id: games.id })
  if (!updated.length) throw new ActionError(NOT_FOUND)

  const formatIds = await syncFormats(tx, gameId, input.formats)
  await syncModes(tx, gameId, input.modes, formatIds)
  await syncSkillLevels(tx, gameId, input.skillLevels)
}

/** Saves the formats and returns each one's id by its form key. */
async function syncFormats(tx: Executor, gameId: string, formats: GameInput["formats"]) {
  const existing = await tx.select({ id: gameFormats.id }).from(gameFormats).where(eq(gameFormats.gameId, gameId))
  const keepIds = new Set(formats.flatMap((f) => (f.id ? [f.id] : [])))
  const removed = existing.filter((f) => !keepIds.has(f.id)).map((f) => f.id)

  if (removed.length) {
    const used = await tx
      .selectDistinct({ id: tournaments.formatId })
      .from(tournaments)
      .where(inArray(tournaments.formatId, removed))
    const usedIds = new Set(used.map((u) => u.id))
    const deletable = removed.filter((formatId) => !usedIds.has(formatId))
    if (deletable.length) await tx.delete(gameFormats).where(inArray(gameFormats.id, deletable))
    if (usedIds.size) {
      // Tournaments still reference these; hide them from new tournaments instead.
      await tx
        .update(gameFormats)
        .set({ active: false })
        .where(inArray(gameFormats.id, [...usedIds]))
    }
  }

  const existingIds = new Set(existing.map((f) => f.id))
  const idsByKey = new Map<string, string>()
  for (const [index, format] of formats.entries()) {
    const values = {
      name: format.name,
      teamSize: format.teamSize,
      allowSolo: format.teamSize > 1 ? format.allowSolo : true,
      allowTeams: format.teamSize > 1 ? format.allowTeams : false,
      active: format.active,
      sortOrder: index,
    }
    if (format.id && existingIds.has(format.id)) {
      await tx.update(gameFormats).set(values).where(eq(gameFormats.id, format.id))
      idsByKey.set(format.key, format.id)
    } else {
      const [created] = await tx
        .insert(gameFormats)
        .values({ ...values, gameId })
        .returning({ id: gameFormats.id })
      idsByKey.set(format.key, created.id)
    }
  }
  return idsByKey
}

async function syncModes(tx: Executor, gameId: string, modes: GameInput["modes"], formatIdsByKey: Map<string, string>) {
  const existing = await tx.select({ id: gameModes.id }).from(gameModes).where(eq(gameModes.gameId, gameId))
  const keepIds = new Set(modes.flatMap((m) => (m.id ? [m.id] : [])))
  const removed = existing.filter((m) => !keepIds.has(m.id)).map((m) => m.id)

  if (removed.length) {
    const used = await tx
      .selectDistinct({ id: tournaments.modeId })
      .from(tournaments)
      .where(inArray(tournaments.modeId, removed))
    const usedIds = new Set(used.flatMap((u) => (u.id ? [u.id] : [])))
    const deletable = removed.filter((modeId) => !usedIds.has(modeId))
    if (deletable.length) await tx.delete(gameModes).where(inArray(gameModes.id, deletable))
    if (usedIds.size) {
      // Tournaments still reference these; hide them from new tournaments instead.
      await tx
        .update(gameModes)
        .set({ active: false })
        .where(inArray(gameModes.id, [...usedIds]))
    }
  }

  // Free the (game, lower(name)) unique index first, so modes can swap or reuse names.
  const existingIds = new Set(existing.map((m) => m.id))
  for (const mode of modes) {
    if (mode.id && existingIds.has(mode.id)) {
      await tx
        .update(gameModes)
        .set({ name: `__tmp__${mode.id}` })
        .where(eq(gameModes.id, mode.id))
    }
  }
  for (const [index, mode] of modes.entries()) {
    const values = { name: mode.name, description: mode.description, active: mode.active, sortOrder: index }
    let modeId = mode.id
    if (modeId && existingIds.has(modeId)) {
      await tx.update(gameModes).set(values).where(eq(gameModes.id, modeId))
      await tx.delete(gameModeFormats).where(eq(gameModeFormats.modeId, modeId))
    } else {
      const [created] = await tx
        .insert(gameModes)
        .values({ ...values, gameId })
        .returning({ id: gameModes.id })
      modeId = created.id
    }
    const formatIds = [...new Set(mode.formatKeys.map((key) => formatIdsByKey.get(key)))]
    if (formatIds.some((formatId) => !formatId)) {
      throw new ActionError(`"${mode.name}" refers to a format that doesn't exist.`)
    }
    await tx.insert(gameModeFormats).values(formatIds.map((formatId) => ({ modeId: modeId!, formatId: formatId! })))
  }
}

async function syncSkillLevels(tx: Executor, gameId: string, levels: GameInput["skillLevels"]) {
  const existing = await tx
    .select({ id: skillLevels.id, label: skillLevels.label })
    .from(skillLevels)
    .where(eq(skillLevels.gameId, gameId))
  const keepIds = new Set(levels.flatMap((l) => (l.id ? [l.id] : [])))
  const removed = existing.filter((l) => !keepIds.has(l.id))

  if (removed.length) {
    const usage = await tx
      .select({ skillLevelId: playerGames.skillLevelId, players: count() })
      .from(playerGames)
      .where(
        inArray(
          playerGames.skillLevelId,
          removed.map((l) => l.id)
        )
      )
      .groupBy(playerGames.skillLevelId)
    if (usage.length) {
      const label = removed.find((l) => l.id === usage[0].skillLevelId)?.label ?? "that rank"
      const players = usage[0].players === 1 ? "1 player has" : `${usage[0].players} players have`
      throw new ActionError(`${players} the rank "${label}". Rename it instead, or move them to another rank first.`)
    }
    await tx.delete(skillLevels).where(
      inArray(
        skillLevels.id,
        removed.map((l) => l.id)
      )
    )
  }

  // Temporarily offset labels to dodge the (game, lower(label)) unique index while reordering/renaming.
  const existingIds = new Set(existing.map((l) => l.id))
  for (const level of levels) {
    if (level.id && existingIds.has(level.id)) {
      await tx
        .update(skillLevels)
        .set({ label: `__tmp__${level.id}` })
        .where(eq(skillLevels.id, level.id))
    }
  }
  for (const [rank, level] of levels.entries()) {
    if (level.id && existingIds.has(level.id)) {
      await tx.update(skillLevels).set({ label: level.label, rank }).where(eq(skillLevels.id, level.id))
    } else {
      await tx.insert(skillLevels).values({ gameId, label: level.label, rank })
    }
  }
}
