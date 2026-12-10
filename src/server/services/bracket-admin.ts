import "server-only"

import { and, count, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm"

import { applyEdit, type BracketEdit, type MatchKey } from "@/engine"
import { db, type Executor } from "@/lib/db"
import { divisions, engineFlags, entries, entryMembers, matches, tournaments } from "@/lib/db/schema"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { assertRevision, loadBracketState, lockTournament, logDivisionEvent, saveBracketState } from "./bracket-store"
import { rebuildDivisionDerived } from "./derived"

export type ClientEdit =
  | { op: "swap"; a: string; b: string }
  | { op: "move"; entry: string; toSlot: number }
  | { op: "setSeeds"; order: string[]; reseat: boolean }
  | { op: "add"; entry: string; slot?: number }
  | { op: "remove"; entry: string }
  | { op: "reinstate"; entry: string }
  | { op: "regenerate" }

/** An audit-log line naming who was affected, e.g. "Swapped Sara Santos and Lucia Ibrahim". */
async function describeEdit(tx: Executor, edit: ClientEdit, withdrew: boolean) {
  const ids = edit.op === "swap" ? [edit.a, edit.b] : "entry" in edit ? [edit.entry] : []
  const rows = ids.length
    ? await tx.select({ id: entries.id, name: entries.name }).from(entries).where(inArray(entries.id, ids))
    : []
  const name = (id: string) => rows.find((r) => r.id === id)?.name ?? "an entry"
  switch (edit.op) {
    case "swap":
      return `Swapped ${name(edit.a)} and ${name(edit.b)}`
    case "move":
      return `Moved ${name(edit.entry)} to an open slot`
    case "add":
      return `Added ${name(edit.entry)}`
    case "remove":
      return withdrew ? `Withdrew ${name(edit.entry)} (their next match is a walkover)` : `Removed ${name(edit.entry)}`
    case "reinstate":
      return `Reinstated ${name(edit.entry)}`
    case "setSeeds":
      return "Changed the seeds"
    case "regenerate":
      return "Redrew the bracket"
  }
}

/**
 * Applies one edit to a division's bracket through the engine, which rejects
 * anything that would contradict recorded results. The division must be one
 * of `tournamentId`'s.
 */
export async function editDivision(
  tournamentId: string,
  divisionId: string,
  edit: ClientEdit,
  expectedRevision: number,
  actorId: string | null
) {
  return db.transaction((tx) => editDivisionIn(tx, tournamentId, divisionId, edit, expectedRevision, actorId))
}

async function editDivisionIn(
  tx: Executor,
  tournamentId: string,
  divisionId: string,
  edit: ClientEdit,
  /** The revision the edit was made against; undefined applies it to the current one. */
  expectedRevision: number | undefined,
  actorId: string | null
) {
  const t = await lockTournament(tx, tournamentId)
  if (t.status === "canceled") throw new ActionError("This tournament was canceled.")
  const { division, state } = await loadBracketState(tx, divisionId, { forUpdate: true, tournamentId })
  assertRevision(division, expectedRevision)
  if (division.status === "completed") throw new ActionError("This bracket is complete. Correct a result instead.")

  let engineEdit: BracketEdit
  if (edit.op === "regenerate") {
    const rows = await tx
      .select({ id: entries.id, strength: entries.strength })
      .from(entries)
      .where(and(eq(entries.divisionId, divisionId), eq(entries.status, "active")))
    const rngSeed = Math.floor(Math.random() * 2 ** 31)
    await tx.update(divisions).set({ rngSeed }).where(eq(divisions.id, divisionId))
    engineEdit = {
      op: "regenerate",
      entries: rows.map((r) => ({ id: r.id, strength: r.strength ?? 0 })),
      options: { thirdPlace: division.thirdPlaceMatch, draw: t.drawMode, rngSeed, format: division.format },
    }
  } else if (edit.op === "add") {
    const [entry] = await tx
      .select({ id: entries.id })
      .from(entries)
      .where(
        and(eq(entries.id, edit.entry), eq(entries.tournamentId, division.tournamentId), isNull(entries.divisionId))
      )
      .limit(1)
    if (!entry) throw new ActionError("That entry isn't waiting to be placed.")
    await tx.update(entries).set({ divisionId }).where(eq(entries.id, edit.entry))
    // Placing a flagged entry by hand settles its flags.
    await tx
      .update(engineFlags)
      .set({ resolvedAt: new Date(), resolvedBy: actorId })
      .where(and(eq(engineFlags.entryId, edit.entry), isNull(engineFlags.resolvedAt)))
    engineEdit = edit
  } else {
    engineEdit = edit as BracketEdit
  }

  const result = applyEdit(state, engineEdit)
  if (!result.ok) throw new ActionError(result.error.message)
  let next = result.value.state

  // An entry taken out of the draw (not withdrawn mid-tournament) goes back to the unplaced pool.
  const withdrew = edit.op === "remove" && next.withdrawn.includes(edit.entry)
  if (edit.op === "remove" && !withdrew) {
    await tx.update(entries).set({ divisionId: null, seed: null }).where(eq(entries.id, edit.entry))
    const seeds = { ...next.seeds }
    delete seeds[edit.entry]
    next = { ...next, seeds }
  }

  const saved = await saveBracketState(tx, division, next)
  await logDivisionEvent(tx, {
    tournamentId: division.tournamentId,
    divisionId,
    revision: saved.revision,
    actorId,
    kind: `edit:${edit.op}`,
    summary: await describeEdit(tx, edit, withdrew),
    payload: { edit },
  })
  // A withdrawal can decide matches (walkovers) and so change placements.
  if (division.status !== "draft") await rebuildDivisionDerived(tx, divisionId, new Date())
  return {
    revision: saved.revision,
    changed: result.value.changed as MatchKey[],
    warnings: result.warnings.map((w) => w.message),
    published: division.status !== "draft",
  }
}

/**
 * Moves one of a tournament's entries into its bracket or out to the unplaced
 * pool, e.g. a team that was missing players once it's complete. All or
 * nothing: if it can't join the target bracket, it stays where it was.
 */
export async function moveEntryToDivision(
  tournamentId: string,
  entryId: string,
  targetDivisionId: string | null,
  actorId: string
) {
  await db.transaction(async (tx) => {
    await lockTournament(tx, tournamentId)
    const [entry] = await tx
      .select({ divisionId: entries.divisionId })
      .from(entries)
      .where(and(eq(entries.id, entryId), eq(entries.tournamentId, tournamentId)))
      .limit(1)
    if (!entry) throw new ActionError(NOT_FOUND)
    if (entry.divisionId === targetDivisionId) return
    // The target first, so nothing moves when it isn't one of this tournament's brackets.
    if (targetDivisionId) {
      const [target] = await tx
        .select({ id: divisions.id })
        .from(divisions)
        .where(and(eq(divisions.id, targetDivisionId), eq(divisions.tournamentId, tournamentId)))
        .limit(1)
      if (!target) throw new ActionError("That bracket no longer exists.")
    }
    // The tournament is locked, so both edits apply to the brackets as they are now.
    if (entry.divisionId) {
      await editDivisionIn(tx, tournamentId, entry.divisionId, { op: "remove", entry: entryId }, undefined, actorId)
    }
    if (targetDivisionId) {
      await editDivisionIn(tx, tournamentId, targetDivisionId, { op: "add", entry: entryId }, undefined, actorId)
    }
  })
}

/**
 * A refunded player leaves the competition. An unplayed entry leaves its
 * bracket (the opponent gets a bye) and is dropped; an entry that already
 * played withdraws (its next match is a walkover) and keeps its history. A
 * team that hasn't played yet just loses that member. A canceled
 * tournament's brackets stay as they were.
 */
export async function removeRegistrationFromBrackets(registrationId: string, actorId: string | null, now: Date) {
  await db
    .update(engineFlags)
    .set({ resolvedAt: now, resolvedBy: actorId })
    .where(and(eq(engineFlags.registrationId, registrationId), isNull(engineFlags.resolvedAt)))
  const [member] = await db
    .select({
      entryId: entryMembers.entryId,
      tournamentId: entries.tournamentId,
      tournamentStatus: tournaments.status,
      divisionId: entries.divisionId,
      divisionStatus: divisions.status,
    })
    .from(entryMembers)
    .innerJoin(entries, eq(entries.id, entryMembers.entryId))
    .innerJoin(tournaments, eq(tournaments.id, entries.tournamentId))
    .leftJoin(divisions, eq(divisions.id, entries.divisionId))
    .where(eq(entryMembers.registrationId, registrationId))
    .limit(1)
  if (!member) return
  const played = member.divisionStatus === "in_progress" || member.divisionStatus === "completed"

  const [{ n: teammates }] = await db
    .select({ n: count() })
    .from(entryMembers)
    .where(and(eq(entryMembers.entryId, member.entryId), ne(entryMembers.registrationId, registrationId)))
  if (teammates > 0) {
    if (!played) await db.delete(entryMembers).where(eq(entryMembers.registrationId, registrationId))
    return
  }

  await db
    .update(engineFlags)
    .set({ resolvedAt: now, resolvedBy: actorId })
    .where(and(eq(engineFlags.entryId, member.entryId), isNull(engineFlags.resolvedAt)))
  const { divisionId } = member
  if (divisionId && member.divisionStatus !== "completed" && member.tournamentStatus !== "canceled") {
    // Whatever the bracket looks like now: the tournament's lock keeps anything else from changing it meanwhile.
    await db.transaction((tx) =>
      editDivisionIn(tx, member.tournamentId, divisionId, { op: "remove", entry: member.entryId }, undefined, actorId)
    )
  }
  // Never played: nothing to keep.
  await db.delete(entries).where(and(eq(entries.id, member.entryId), isNull(entries.divisionId)))
}

/**
 * Makes one of a tournament's draft brackets visible to players; the
 * tournament goes live with its first published bracket. Never in a canceled
 * or finished tournament (the tournament's row is locked, so a cancellation
 * can't slip in between).
 */
export async function publishDivision(tournamentId: string, divisionId: string, actorId: string | null, now: Date) {
  return db.transaction(async (tx) => {
    const t = await lockTournament(tx, tournamentId)
    if (t.status === "canceled") throw new ActionError("This tournament was canceled.")
    if (t.status === "completed") throw new ActionError("This tournament is over.")
    if (t.status === "draft") throw new ActionError("Publish the tournament first.")
    const [division] = await tx
      .select()
      .from(divisions)
      .where(and(eq(divisions.id, divisionId), eq(divisions.tournamentId, tournamentId)))
      .for("update")
      .limit(1)
    if (!division) throw new ActionError("That bracket no longer exists.")
    if (division.status !== "draft") throw new ActionError("This bracket is already published.")
    await tx.update(divisions).set({ status: "published", publishedAt: now }).where(eq(divisions.id, divisionId))
    await tx
      .update(tournaments)
      .set({ status: "in_progress" })
      .where(and(eq(tournaments.id, division.tournamentId), eq(tournaments.status, "published")))
    await logDivisionEvent(tx, {
      tournamentId: division.tournamentId,
      divisionId,
      revision: division.revision,
      actorId,
      kind: "published",
      summary: "Published the bracket",
      at: now,
    })
    return { tournamentId: division.tournamentId, divisionId }
  })
}

/** Takes one of a tournament's published brackets back to draft, while no results are in. */
export async function unpublishDivision(tournamentId: string, divisionId: string, actorId: string) {
  return db.transaction(async (tx) => {
    const t = await lockTournament(tx, tournamentId)
    if (t.status === "canceled") throw new ActionError("This tournament was canceled.")
    const [division] = await tx
      .select()
      .from(divisions)
      .where(and(eq(divisions.id, divisionId), eq(divisions.tournamentId, tournamentId)))
      .for("update")
      .limit(1)
    if (!division) throw new ActionError("That bracket no longer exists.")
    if (division.status !== "published")
      throw new ActionError("Only a published bracket without results can go back to draft.")
    const [played] = await tx
      .select({ n: count() })
      .from(matches)
      .where(and(eq(matches.divisionId, divisionId), isNotNull(matches.resultWinnerEntryId)))
    if (played.n) throw new ActionError("Results have been entered, so this bracket can't go back to draft.")
    await tx.update(divisions).set({ status: "draft", publishedAt: null }).where(eq(divisions.id, divisionId))
    const [stillLive] = await tx
      .select({ n: count() })
      .from(divisions)
      .where(
        and(
          eq(divisions.tournamentId, division.tournamentId),
          inArray(divisions.status, ["published", "in_progress", "completed"])
        )
      )
    if (!stillLive.n) {
      await tx
        .update(tournaments)
        .set({ status: "published" })
        .where(and(eq(tournaments.id, division.tournamentId), eq(tournaments.status, "in_progress")))
    }
    await logDivisionEvent(tx, {
      tournamentId: division.tournamentId,
      divisionId,
      revision: division.revision,
      actorId,
      kind: "unpublished",
      summary: "Moved the bracket back to draft",
    })
  })
}

/** Dismisses one of a tournament's engine flags. Dismissing it again changes nothing. */
export async function resolveFlag(tournamentId: string, flagId: string, actorId: string) {
  const mine = and(eq(engineFlags.id, flagId), eq(engineFlags.tournamentId, tournamentId))
  const resolved = await db
    .update(engineFlags)
    .set({ resolvedAt: new Date(), resolvedBy: actorId })
    .where(and(mine, isNull(engineFlags.resolvedAt)))
    .returning({ id: engineFlags.id })
  if (resolved.length) return
  const [exists] = await db.select({ id: engineFlags.id }).from(engineFlags).where(mine).limit(1)
  if (!exists) throw new ActionError(NOT_FOUND)
}
