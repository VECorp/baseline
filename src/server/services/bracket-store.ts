import "server-only"

import { and, asc, eq, inArray, notInArray } from "drizzle-orm"

import { resolve, type BracketState, type MatchKey, type MatchNode, type RecordedResult } from "@/engine"
import type { Executor } from "@/lib/db"
import { bracketSlots, divisionEvents, divisions, entries, matches, tournaments } from "@/lib/db/schema"
import { ActionError, NOT_FOUND } from "@/server/errors"

export type DivisionRow = typeof divisions.$inferSelect

/** Appends to a bracket's audit log. `at` defaults to the database clock. */
export async function logDivisionEvent(
  tx: Executor,
  event: {
    tournamentId: string
    divisionId: string
    revision: number
    actorId: string | null
    kind: string
    summary: string
    payload?: Record<string, unknown>
    at?: Date
  }
) {
  const { at, ...values } = event
  await tx.insert(divisionEvents).values({ ...values, ...(at ? { createdAt: at } : {}) })
}
type MatchRow = typeof matches.$inferSelect

/** Rebuilds the engine's view of a bracket from stored rows (pure). */
export function buildState(
  division: Pick<DivisionRow, "format" | "thirdPlaceMatch" | "bracketSize">,
  matchRows: MatchRow[],
  slotRows: { slot: number; entryId: string | null }[],
  entryRows: { id: string; seed: number | null; status: "active" | "withdrawn" | "disqualified" }[]
): BracketState {
  const slots: (string | null)[] = Array.from({ length: division.bracketSize }, () => null)
  for (const s of slotRows) if (s.slot < slots.length) slots[s.slot] = s.entryId

  const results: BracketState["results"] = {}
  for (const m of matchRows) {
    if (m.resultWinnerEntryId && m.resultParticipants?.length === 2 && m.resultType) {
      results[m.key as MatchKey] = {
        winner: m.resultWinnerEntryId,
        participants: [m.resultParticipants[0], m.resultParticipants[1]],
        type: m.resultType,
        ...(m.score ? { score: m.score } : {}),
      } satisfies RecordedResult
    }
  }

  return {
    format: division.format,
    thirdPlace: division.thirdPlaceMatch,
    size: division.bracketSize,
    nodes: matchRows.map((m): MatchNode => ({
      key: m.key as MatchKey,
      bracket: m.bracket,
      round: m.round,
      position: m.position,
      sides: [m.sideA, m.sideB],
    })),
    slots,
    seeds: Object.fromEntries(entryRows.filter((e) => e.seed !== null).map((e) => [e.id, e.seed!])),
    withdrawn: entryRows.filter((e) => e.status === "withdrawn").map((e) => e.id),
    results,
  }
}

/**
 * Locks a tournament's row before a change to its brackets. Every bracket
 * change takes this lock first, then the division's, so one tournament's
 * changes happen one at a time and none slips past a cancellation.
 */
export async function lockTournament(tx: Executor, tournamentId: string) {
  const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update").limit(1)
  if (!t) throw new ActionError(NOT_FOUND)
  return t
}

/**
 * Loads a division's bracket as the engine sees it. Locks the division row
 * when `forUpdate`. With `tournamentId`, a division of another tournament is
 * treated as missing.
 */
export async function loadBracketState(
  tx: Executor,
  divisionId: string,
  { forUpdate = false, tournamentId }: { forUpdate?: boolean; tournamentId?: string } = {}
) {
  const query = tx
    .select()
    .from(divisions)
    .where(and(eq(divisions.id, divisionId), tournamentId ? eq(divisions.tournamentId, tournamentId) : undefined))
    .limit(1)
  const [division] = forUpdate ? await query.for("update") : await query
  if (!division) throw new ActionError("That bracket no longer exists.")
  // Sequential: `tx` may be a transaction, which runs one query at a time.
  const matchRows = await tx
    .select()
    .from(matches)
    .where(eq(matches.divisionId, divisionId))
    .orderBy(asc(matches.bracket), asc(matches.round), asc(matches.position))
  const slotRows = await tx
    .select()
    .from(bracketSlots)
    .where(eq(bracketSlots.divisionId, divisionId))
    .orderBy(asc(bracketSlots.slot))
  const entryRows = await tx
    .select({ id: entries.id, seed: entries.seed, status: entries.status })
    .from(entries)
    .where(eq(entries.divisionId, divisionId))

  const state = buildState(division, matchRows, slotRows, entryRows)
  return { division, state, matchIdsByKey: new Map(matchRows.map((m) => [m.key, m.id])) }
}

/**
 * Writes an engine bracket state back to a division: slots, match structure,
 * recorded results and the resolved cache (who plays, status, winner), plus
 * entry seeds and withdrawals. Bumps the division's revision.
 */
export async function saveBracketState(
  tx: Executor,
  division: Pick<DivisionRow, "id" | "revision">,
  state: BracketState,
  { completedAt, enteredBy }: { completedAt?: Map<MatchKey, Date>; enteredBy?: Map<MatchKey, string | null> } = {}
) {
  const resolution = resolve(state)

  await tx.delete(bracketSlots).where(eq(bracketSlots.divisionId, division.id))
  if (state.slots.length) {
    await tx
      .insert(bracketSlots)
      .values(state.slots.map((entryId, slot) => ({ divisionId: division.id, groupNo: 0, slot, entryId })))
  }

  const keys = state.nodes.map((n) => n.key)
  if (keys.length)
    await tx.delete(matches).where(and(eq(matches.divisionId, division.id), notInArray(matches.key, keys)))
  else await tx.delete(matches).where(eq(matches.divisionId, division.id))

  for (const node of state.nodes) {
    const resolved = resolution.byKey.get(node.key)
    const result = state.results[node.key]
    const values = {
      bracket: node.bracket,
      round: node.round,
      position: node.position,
      sideA: node.sides[0],
      sideB: node.sides[1],
      resultType: result?.type ?? null,
      resultWinnerEntryId: result?.winner ?? null,
      resultParticipants: result ? [...result.participants] : null,
      score: result?.score ?? null,
      entryAId: resolved?.sides[0] ?? null,
      entryBId: resolved?.sides[1] ?? null,
      status: resolved?.status ?? "pending",
      winnerEntryId: resolved?.winner ?? null,
      loserEntryId: resolved?.loser ?? null,
      ...(result ? {} : { completedAt: null, enteredBy: null }),
      ...(result && completedAt?.has(node.key) ? { completedAt: completedAt.get(node.key)! } : {}),
      ...(result && enteredBy?.has(node.key) ? { enteredBy: enteredBy.get(node.key) ?? null } : {}),
    }
    await tx
      .insert(matches)
      .values({ divisionId: division.id, key: node.key, ...values })
      .onConflictDoUpdate({ target: [matches.divisionId, matches.key], set: values })
  }

  // Seeds and withdrawals live on the entries.
  for (const [entryId, seed] of Object.entries(state.seeds)) {
    await tx
      .update(entries)
      .set({ seed })
      .where(and(eq(entries.id, entryId), eq(entries.divisionId, division.id)))
  }
  if (state.withdrawn.length) {
    await tx
      .update(entries)
      .set({ status: "withdrawn" })
      .where(and(eq(entries.divisionId, division.id), inArray(entries.id, state.withdrawn)))
  }
  await tx
    .update(entries)
    .set({ status: "active" })
    .where(
      and(
        eq(entries.divisionId, division.id),
        eq(entries.status, "withdrawn"),
        state.withdrawn.length ? notInArray(entries.id, state.withdrawn) : undefined
      )
    )

  const [updated] = await tx
    .update(divisions)
    .set({ bracketSize: state.size, thirdPlaceMatch: Boolean(state.thirdPlace), revision: division.revision + 1 })
    .where(eq(divisions.id, division.id))
    .returning({ revision: divisions.revision })
  return { revision: updated.revision, resolution }
}

/** Optimistic concurrency: reject edits made against an older view of the bracket. */
export function assertRevision(division: Pick<DivisionRow, "revision">, expected: number | undefined) {
  if (expected !== undefined && expected !== division.revision) {
    throw new ActionError("This bracket changed since you opened it. Refresh to see the latest version.")
  }
}
