import "server-only"

import { inArray } from "drizzle-orm"

import {
  correctResult,
  previewCorrection,
  recordResult,
  resolve,
  type BracketState,
  type MatchKey,
  type RecordedResult,
  type ResultInput,
} from "@/engine"
import { db, type Executor } from "@/lib/db"
import { entries } from "@/lib/db/schema"
import { pluralize } from "@/lib/format"
import { ActionError } from "@/server/errors"
import { assertRevision, loadBracketState, lockTournament, logDivisionEvent, saveBracketState } from "./bracket-store"
import { rebuildDivisionDerived } from "./derived"
import { replayGameRatings } from "./ratings"
import { matchLabels, shortLabelFor } from "./match-labels"

const HOW: Record<RecordedResult["type"], string> = {
  played: "",
  forfeit: " by forfeit",
  dq: " by disqualification",
  walkover: " by walkover",
}

/** Unplayed matches whose entrants a correction changed (their players get told). */
function opponentChanges(before: BracketState, after: BracketState): MatchKey[] {
  const previous = resolve(before).byKey
  return resolve(after)
    .matches.filter((m) => m.status === "ready" || m.status === "pending")
    .filter((m) => {
      const was = previous.get(m.key)
      return was && (was.sides[0] !== m.sides[0] || was.sides[1] !== m.sides[1])
    })
    .map((m) => m.key)
}

/** "Leila Rossi beat Sara Santos" (plus how, when it wasn't played out). */
async function describeOutcome(tx: Executor, result: RecordedResult) {
  const rows = await tx
    .select({ id: entries.id, name: entries.name })
    .from(entries)
    .where(inArray(entries.id, result.participants))
  const name = (id: string | undefined) => rows.find((r) => r.id === id)?.name ?? "TBD"
  const loser = result.participants.find((p) => p !== result.winner)
  return `${name(result.winner)} beat ${name(loser)}${HOW[result.type]}`
}

/**
 * Records (or corrects) a match result in one of a tournament's brackets.
 * Winners advance automatically. For a correction that changes the winner,
 * `confirmInvalidate` must list exactly the later results it wipes (from
 * previewMatchResult), so nothing is lost by surprise.
 */
export async function saveMatchResult(params: {
  tournamentId: string
  divisionId: string
  matchKey: MatchKey
  input: ResultInput | null
  expectedRevision: number
  confirmInvalidate: MatchKey[]
  /** null = recorded by the system (e.g. seeded history). */
  actorId: string | null
  now: Date
}) {
  const { tournamentId, divisionId, matchKey, input, expectedRevision, confirmInvalidate, actorId, now } = params
  const outcome = await db.transaction(async (tx) => {
    // Locked first, so a result can't land in a tournament that's being canceled.
    const t = await lockTournament(tx, tournamentId)
    if (t.status === "canceled") throw new ActionError("This tournament was canceled.")
    const { division, state } = await loadBracketState(tx, divisionId, { forUpdate: true, tournamentId })
    assertRevision(division, expectedRevision)
    if (division.status === "draft") throw new ActionError("Publish this bracket before entering results.")
    const existing = state.results[matchKey]

    let next
    let invalidated: { key: MatchKey }[] = []
    if (!existing) {
      if (!input) throw new ActionError("There's no result to clear.")
      const result = recordResult(state, matchKey, input)
      if (!result.ok) throw new ActionError(result.error.message)
      next = result.value
    } else {
      const result = correctResult(state, matchKey, input, confirmInvalidate)
      if (!result.ok) {
        throw new ActionError(
          result.error.code === "STALE_CONFIRMATION"
            ? "The bracket changed while you were confirming. Please review the correction again."
            : result.error.message
        )
      }
      next = result.value.state
      invalidated = result.value.invalidated
    }

    const saved = await saveBracketState(tx, division, next, {
      completedAt: new Map(input ? [[matchKey, now]] : []),
      enteredBy: new Map(input ? [[matchKey, actorId]] : []),
    })
    // Labels are taken before the change, so a clear still names the match as the admin saw it.
    const label = shortLabelFor(state, matchKey)
    const recorded = next.results[matchKey]
    const outcome = recorded ? await describeOutcome(tx, recorded) : ""
    const cleared = invalidated.length ? ` (cleared ${pluralize(invalidated.length, "later result")})` : ""
    await logDivisionEvent(tx, {
      tournamentId: division.tournamentId,
      divisionId,
      revision: saved.revision,
      actorId,
      kind: existing ? "result:corrected" : "result:recorded",
      summary: !recorded
        ? `Cleared the ${label} result${cleared}`
        : `${existing ? "Corrected " : ""}${label}: ${outcome}${cleared}`,
      // Cleared results are archived here so nothing is lost.
      payload: { matchKey, input, previous: existing ?? null, invalidated },
      at: now,
    })
    await rebuildDivisionDerived(tx, divisionId, now)
    return { revision: saved.revision, gameId: t.gameId, changed: existing ? opponentChanges(state, next) : [] }
  })
  // Ratings depend on every result in the game; rebuild after the bracket is saved.
  await db.transaction((tx) => replayGameRatings(tx, outcome.gameId, now))
  return outcome
}

/** Which later results a correction would wipe (shown before confirming it). */
export async function previewMatchResult(
  tournamentId: string,
  divisionId: string,
  matchKey: MatchKey,
  input: ResultInput | null
) {
  const { state } = await loadBracketState(db, divisionId, { tournamentId })
  if (!state.results[matchKey]) return { invalidates: [] as { key: MatchKey; label: string }[] }
  const preview = previewCorrection(state, matchKey, input)
  if (!preview.ok) throw new ActionError(preview.error.message)
  const labels = matchLabels(state)
  return { invalidates: preview.value.invalidates.map((key) => ({ key, label: labels.get(key) ?? key })) }
}
