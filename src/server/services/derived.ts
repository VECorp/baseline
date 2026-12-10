import "server-only"

import { and, asc, count, eq, inArray, isNotNull, ne, sql } from "drizzle-orm"

import {
  allocatePayouts,
  computePlacements,
  countsForRating,
  placeAmounts,
  playerPrizes,
  profileScore,
  replayRatings,
  resolve,
  type PayoutLine,
  type PayoutStructure,
  type PlacementGroup,
  type RatedMatch,
} from "@/engine"
import { db, type Executor } from "@/lib/db"
import { toEngineMatchmaking } from "@/lib/game/matchmaking"
import { prizeRuleFor } from "@/lib/tournaments/prizes"
import {
  bracketSlots,
  divisions,
  entries,
  entryMembers,
  matchParticipants,
  matches,
  payoutPlaces,
  payouts,
  placements,
  playerProfiles,
  playerRatings,
  playerGames,
  registrations,
  skillLevels,
  games,
  tournaments,
} from "@/lib/db/schema"
import { buildState } from "./bracket-store"

/**
 * Rebuilds a division's derived data from its results: placements, the
 * per-player match rows behind stats/head-to-head, payouts, and completion.
 */
export async function rebuildDivisionDerived(tx: Executor, divisionId: string, now: Date) {
  const [division] = await tx.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1)
  if (!division) return
  const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, division.tournamentId)).limit(1)
  // Sequential: a transaction runs one query at a time.
  const matchRows = await tx.select().from(matches).where(eq(matches.divisionId, divisionId))
  const slotRows = await tx.select().from(bracketSlots).where(eq(bracketSlots.divisionId, divisionId))
  const entryRows = await tx.select().from(entries).where(eq(entries.divisionId, divisionId))
  const members = await tx
    .select({ entryId: entryMembers.entryId, userId: entryMembers.userId })
    .from(entryMembers)
    .where(eq(entryMembers.tournamentId, division.tournamentId))
  const state = buildState(division, matchRows, slotRows, entryRows)
  const resolution = resolve(state)
  const standings = computePlacements(state, resolution)

  // Placements (partial while the bracket is running).
  await tx.delete(placements).where(eq(placements.divisionId, divisionId))
  const placementRows = standings.groups.flatMap((g) =>
    g.entries.map((entryId) => ({
      divisionId,
      entryId,
      tournamentId: division.tournamentId,
      placeFrom: g.place,
      placeTo: g.place + (g.span ?? g.entries.length) - 1,
    }))
  )
  if (placementRows.length) await tx.insert(placements).values(placementRows)

  // One row per player per decided match (byes and voids excluded).
  const membersByEntry = new Map<string, string[]>()
  for (const m of members) membersByEntry.set(m.entryId, [...(membersByEntry.get(m.entryId) ?? []), m.userId])
  const divisionMatchIds = matchRows.map((m) => m.id)
  if (divisionMatchIds.length)
    await tx.delete(matchParticipants).where(inArray(matchParticipants.matchId, divisionMatchIds))
  const participantRows: (typeof matchParticipants.$inferInsert)[] = []
  for (const m of matchRows) {
    if (!m.resultWinnerEntryId || !m.resultParticipants || m.resultParticipants.length !== 2 || !m.resultType) continue
    const [p0, p1] = m.resultParticipants
    // Games won by each side of the series, oriented to the result's participants.
    const totals = m.score ? [m.score.a, m.score.b] : null
    for (const [index, entryId] of [p0, p1].entries()) {
      const opponent = index === 0 ? p1 : p0
      for (const userId of membersByEntry.get(entryId) ?? []) {
        participantRows.push({
          matchId: m.id,
          userId,
          entryId,
          opponentEntryId: opponent,
          tournamentId: division.tournamentId,
          gameId: t.gameId,
          won: m.resultWinnerEntryId === entryId,
          resultType: m.resultType,
          pointsFor: totals ? totals[index] : null,
          pointsAgainst: totals ? totals[1 - index] : null,
          completedAt: m.completedAt ?? now,
        })
      }
    }
  }
  if (participantRows.length) await tx.insert(matchParticipants).values(participantRows)

  // Completion status.
  const anyResult = matchRows.some((m) => m.resultWinnerEntryId)
  const nextStatus = standings.complete
    ? "completed"
    : anyResult
      ? "in_progress"
      : division.status === "draft"
        ? "draft"
        : "published"
  await tx
    .update(divisions)
    .set({ status: nextStatus, completedAt: standings.complete ? (division.completedAt ?? now) : null })
    .where(eq(divisions.id, divisionId))

  await rebuildDivisionPayouts(tx, { ...division, status: nextStatus }, t, standings.complete ? standings.groups : null)
  await syncTournamentStatus(tx, division.tournamentId, now)
}

/** Stored standings, regrouped for payout allocation (entries tied on a place share it). */
export function placementGroups(rows: { entryId: string; placeFrom: number }[]): PlacementGroup[] {
  const byPlace = new Map<number, string[]>()
  for (const r of rows) byPlace.set(r.placeFrom, [...(byPlace.get(r.placeFrom) ?? []), r.entryId])
  return [...byPlace.entries()].sort(([a], [b]) => a - b).map(([place, entries]) => ({ place, entries }))
}

/**
 * What a finished division should pay, entry by entry (nothing while it's
 * still being played), plus prize money for places nobody reached, which
 * stays with the house.
 */
export async function payoutLinesFor(
  tx: Executor,
  division: typeof divisions.$inferSelect,
  t: typeof tournaments.$inferSelect,
  groups: PlacementGroup[] | null
): Promise<{ lines: PayoutLine[]; unclaimedCents: number }> {
  if (!groups) return { lines: [], unclaimedCents: 0 }
  const places = await tx
    .select()
    .from(payoutPlaces)
    .where(eq(payoutPlaces.tournamentId, t.id))
    .orderBy(asc(payoutPlaces.place))
  const structure = payoutStructureFor(division.payoutOverride, t.payoutKind, places)
  const pool = structure.kind === "percent" ? await divisionPoolCents(tx, division.id) : 0
  const seeds = await tx
    .select({ id: entries.id, seed: entries.seed })
    .from(entries)
    .where(eq(entries.divisionId, division.id))
  const seedOrder = seeds
    .filter((s) => s.seed !== null)
    .sort((a, b) => a.seed! - b.seed!)
    .map((s) => s.id)
  const { payouts: lines, unclaimedCents } = allocatePayouts(groups, placeAmounts(structure, pool), seedOrder)
  if (structure.kind !== "percent") return { lines, unclaimedCents }

  // A share of entry fees is paid per player: split evenly, rounded up to the
  // dollar and capped per player. A team's line is its players' total.
  const members = await tx
    .select({ entryId: entryMembers.entryId, n: count() })
    .from(entryMembers)
    .innerJoin(entries, eq(entries.id, entryMembers.entryId))
    .where(eq(entries.divisionId, division.id))
    .groupBy(entryMembers.entryId)
  const playersOf = new Map(members.map((m) => [m.entryId, m.n]))
  const shared = playerPrizes(lines, (entryId) => playersOf.get(entryId) ?? t.rules.teamSize, prizeRuleFor(t), pool)
  return {
    lines: shared.map(({ entryId, placeFrom, placeTo, cents }) => ({ entryId, placeFrom, placeTo, cents })),
    unclaimedCents,
  }
}

/** Recomputes owed payouts for a division. Rows already marked paid are never changed silently. */
async function rebuildDivisionPayouts(
  tx: Executor,
  division: typeof divisions.$inferSelect,
  t: typeof tournaments.$inferSelect,
  groups: PlacementGroup[] | null
) {
  const existing = await tx
    .select()
    .from(payouts)
    .where(and(eq(payouts.divisionId, division.id), ne(payouts.status, "void")))
  const { lines } = await payoutLinesFor(tx, division, t, groups)

  const byEntry = new Map(lines.map((l) => [l.entryId, l]))
  for (const row of existing) {
    const line = byEntry.get(row.entryId)
    const same =
      line && line.cents === row.amountCents && line.placeFrom === row.placeFrom && line.placeTo === row.placeTo
    if (same) {
      byEntry.delete(row.entryId)
      continue
    }
    if (row.status === "paid" || row.status === "needs_review") {
      // Money already went out (or is under review): flag it rather than change it.
      await tx.update(payouts).set({ status: "needs_review" }).where(eq(payouts.id, row.id))
      if (line) byEntry.delete(row.entryId)
    } else {
      await tx.update(payouts).set({ status: "void" }).where(eq(payouts.id, row.id))
    }
  }
  const fresh = [...byEntry.values()].filter((l) => l.cents > 0)
  if (fresh.length) {
    await tx.insert(payouts).values(
      fresh.map((l) => ({
        tournamentId: t.id,
        divisionId: division.id,
        entryId: l.entryId,
        placeFrom: l.placeFrom,
        placeTo: l.placeTo,
        amountCents: l.cents,
      }))
    )
  }
}

/** A division's payout structure: its own override, else the tournament's places. */
export function payoutStructureFor(
  override: PayoutStructure | null,
  kind: "fixed" | "percent",
  places: { amountCents: number | null; basisPoints: number | null }[]
): PayoutStructure {
  if (override) return override
  return kind === "fixed"
    ? { kind: "fixed", cents: places.map((p) => p.amountCents ?? 0) }
    : { kind: "percent", basisPoints: places.map((p) => p.basisPoints ?? 0) }
}

/** Entry fees collected (net of refunds) from the players in a division. */
export async function divisionPoolCents(tx: Executor, divisionId: string) {
  const [row] = await tx
    .select({
      cents: sql<number>`coalesce(sum(${registrations.amountCents} - ${registrations.refundedCents}), 0)`.mapWith(
        Number
      ),
    })
    .from(entryMembers)
    .innerJoin(entries, eq(entries.id, entryMembers.entryId))
    .innerJoin(registrations, eq(registrations.id, entryMembers.registrationId))
    .where(and(eq(entries.divisionId, divisionId), eq(registrations.status, "confirmed")))
  return row?.cents ?? 0
}

/** A tournament is live once a bracket is published and completed once every bracket is. */
export async function syncTournamentStatus(tx: Executor, tournamentId: string, now: Date) {
  const [t] = await tx
    .select({ status: tournaments.status })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1)
  if (!t || t.status === "canceled" || t.status === "draft") return
  const rows = await tx
    .select({ status: divisions.status })
    .from(divisions)
    .where(eq(divisions.tournamentId, tournamentId))
  const live = rows.filter((d) => d.status !== "draft")
  const allDone = rows.length > 0 && rows.every((d) => d.status === "completed")
  const next = allDone ? "completed" : live.length ? "in_progress" : "published"
  if (next !== t.status) {
    await tx
      .update(tournaments)
      .set({ status: next, completedAt: next === "completed" ? now : null })
      .where(eq(tournaments.id, tournamentId))
  }
}

/**
 * Replays every rated match in the game to rebuild Elo from scratch. Each
 * player starts from their current profile rating. Fast at community scale.
 */
export async function replayGameRatings(tx: Executor, gameId: string, now: Date) {
  const rows = await tx
    .select({
      matchId: matchParticipants.matchId,
      userId: matchParticipants.userId,
      entryId: matchParticipants.entryId,
      won: matchParticipants.won,
      resultType: matchParticipants.resultType,
      completedAt: matchParticipants.completedAt,
    })
    .from(matchParticipants)
    .where(eq(matchParticipants.gameId, gameId))
    .orderBy(asc(matchParticipants.completedAt), asc(matchParticipants.matchId))

  const byMatch = new Map<string, typeof rows>()
  for (const r of rows) byMatch.set(r.matchId, [...(byMatch.get(r.matchId) ?? []), r])
  const history: RatedMatch[] = []
  for (const [matchId, list] of byMatch) {
    const type = list[0].resultType
    if (!countsForRating(type)) continue
    const winners = list.filter((r) => r.won)
    const losers = list.filter((r) => !r.won)
    if (!winners.length || !losers.length) continue
    history.push({
      matchId,
      completedAt: list[0].completedAt.toISOString(),
      sideA: winners.map((r) => r.userId),
      sideB: losers.map((r) => r.userId),
      winner: "A",
      type,
    })
  }

  const userIds = [...new Set(rows.map((r) => r.userId))]
  await tx.delete(playerRatings).where(eq(playerRatings.gameId, gameId))
  if (!userIds.length) return

  // Starting point: each player's current profile rating (rank and experience).
  const [game] = await tx.select({ matchmaking: games.matchmaking }).from(games).where(eq(games.id, gameId)).limit(1)
  const profiles = await tx
    .select({
      userId: playerProfiles.userId,
      birthDate: playerProfiles.birthDate,
      debutYear: playerGames.debutYear,
      skillRank: skillLevels.rank,
    })
    .from(playerProfiles)
    .leftJoin(playerGames, and(eq(playerGames.userId, playerProfiles.userId), eq(playerGames.gameId, gameId)))
    .leftJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
    .where(inArray(playerProfiles.userId, userIds))
  const [{ levels }] = await tx.select({ levels: count() }).from(skillLevels).where(eq(skillLevels.gameId, gameId))
  const config = toEngineMatchmaking(game.matchmaking)
  const initial = new Map(
    profiles.map((p) => [
      p.userId,
      profileScore(
        {
          userId: p.userId,
          skillRank: p.skillRank,
          skillLevels: Math.max(levels, 1),
          debutYear: p.debutYear,
          birthDate: p.birthDate,
        },
        config,
        now
      ).rating,
    ])
  )
  const replayed = replayRatings(history, initial)
  const values = [...replayed.entries()].map(([userId, state]) => ({
    userId,
    gameId,
    rating: state.rating,
    ratedMatches: state.matches,
    updatedAt: now,
  }))
  if (values.length) await tx.insert(playerRatings).values(values)
}

/** Rebuilds every bracket with results in a tournament (e.g. after a refund changes a prize pool). */
export async function rebuildTournamentDerived(tournamentId: string, now: Date) {
  await db.transaction(async (tx) => {
    const rows = await tx
      .selectDistinct({ id: matches.divisionId })
      .from(matches)
      .innerJoin(divisions, eq(divisions.id, matches.divisionId))
      .where(and(eq(divisions.tournamentId, tournamentId), isNotNull(matches.resultWinnerEntryId)))
    for (const { id } of rows) await rebuildDivisionDerived(tx, id, now)
  })
}
