/**
 * resolve(): the single source of truth for what a bracket currently looks like.
 *
 * Given the stored facts (nodes, slots, withdrawals, recorded results) it
 * derives who plays in every match, byes, readiness, winners and losers, and
 * reports CONFLICTS: stored results whose participants no longer match the
 * bracket. Bye propagation, validating admin edits and result corrections all
 * reuse this one function.
 */
import {
  EngineError,
  type BracketKind,
  type BracketState,
  type Conflict,
  type EntryId,
  type MatchKey,
  type MatchNode,
  type RecordedResult,
  type Resolution,
  type ResolvedMatch,
  type Score,
  type Side,
  type SideSource,
} from "../types"

const BRACKET_ORDER: Record<BracketKind, number> = { RR: 0, W: 1, L: 2, P3: 3, GF: 4 }

function compareNodes(a: MatchNode, b: MatchNode): number {
  return a.round - b.round || BRACKET_ORDER[a.bracket] - BRACKET_ORDER[b.bracket] || a.position - b.position
}

/** Nodes in dependency order (Kahn's algorithm with a stable round/bracket/position tie-break). */
export function orderNodes(nodes: readonly MatchNode[]): MatchNode[] {
  const byKey = new Map(nodes.map((node) => [node.key, node]))
  if (byKey.size !== nodes.length) throw new EngineError("INVALID_INPUT", "Duplicate match keys")

  const inDegree = new Map<MatchKey, number>()
  const dependents = new Map<MatchKey, MatchKey[]>()
  for (const node of nodes) inDegree.set(node.key, 0)
  for (const node of nodes) {
    for (const source of node.sides) {
      if (source.kind !== "winner" && source.kind !== "loser") continue
      if (!byKey.has(source.from)) {
        throw new EngineError("INVALID_INPUT", `Match ${node.key} depends on unknown match ${source.from}`)
      }
      inDegree.set(node.key, inDegree.get(node.key)! + 1)
      dependents.set(source.from, [...(dependents.get(source.from) ?? []), node.key])
    }
  }

  const ready = nodes.filter((node) => inDegree.get(node.key) === 0).sort(compareNodes)
  const ordered: MatchNode[] = []
  while (ready.length > 0) {
    const node = ready.shift()!
    ordered.push(node)
    for (const key of dependents.get(node.key) ?? []) {
      const remaining = inDegree.get(key)! - 1
      inDegree.set(key, remaining)
      if (remaining === 0) {
        ready.push(byKey.get(key)!)
        ready.sort(compareNodes)
      }
    }
  }
  if (ordered.length !== nodes.length) throw new EngineError("CYCLE", "Bracket structure has a cycle")
  return ordered
}

function sideFrom(source: SideSource, state: BracketState, resolved: Map<MatchKey, ResolvedMatch>): Side {
  switch (source.kind) {
    case "slot":
      return state.slots[source.slot] ?? null
    case "entry":
      return source.entry
    case "winner":
      return resolved.get(source.from)?.winner
    case "loser":
      return resolved.get(source.from)?.loser
  }
}

/** Flips a score that was recorded with the participants in the other order. */
export function flipScore(score: Score): Score {
  return { mode: "series", a: score.b, b: score.a }
}

function sameParticipants(result: RecordedResult, a: EntryId, b: EntryId): boolean {
  const [x, y] = result.participants
  return (x === a && y === b) || (x === b && y === a)
}

export function resolve(state: BracketState): Resolution {
  const withdrawn = new Set(state.withdrawn)
  const resolved = new Map<MatchKey, ResolvedMatch>()
  const conflicts: Conflict[] = []

  for (const node of orderNodes(state.nodes)) {
    const sides = [sideFrom(node.sides[0], state, resolved), sideFrom(node.sides[1], state, resolved)] as [Side, Side]
    const [a, b] = sides
    const recorded = state.results[node.key]
    const base = { key: node.key, bracket: node.bracket, round: node.round, position: node.position, sides }
    let match: ResolvedMatch

    if (a === undefined || b === undefined) {
      match = { ...base, status: "pending", winner: undefined, loser: undefined, walkover: false }
      if (recorded) conflicts.push({ key: node.key, reason: "not_ready", result: recorded })
    } else if (a === null || b === null) {
      // At most one entrant: a bye, or nobody advances (void).
      const present = a ?? b
      if (present !== null && !withdrawn.has(present)) {
        match = { ...base, status: "bye", winner: present, loser: null, walkover: false }
      } else {
        match = { ...base, status: "void", winner: null, loser: present, walkover: false }
      }
      if (recorded) conflicts.push({ key: node.key, reason: "not_ready", result: recorded })
    } else if (recorded && sameParticipants(recorded, a, b) && (recorded.winner === a || recorded.winner === b)) {
      const loser = recorded.winner === a ? b : a
      const score = recorded.score && (recorded.participants[0] === a ? recorded.score : flipScore(recorded.score))
      match = { ...base, status: "completed", winner: recorded.winner, loser, result: recorded, walkover: false, score }
    } else {
      if (recorded) {
        const reason = sameParticipants(recorded, a, b) ? "invalid_winner" : "participants_changed"
        conflicts.push({ key: node.key, reason, result: recorded })
      }
      const aOut = withdrawn.has(a)
      const bOut = withdrawn.has(b)
      if (aOut && bOut) {
        match = { ...base, status: "void", winner: null, loser: null, walkover: false }
      } else if (aOut || bOut) {
        match = { ...base, status: "completed", winner: aOut ? b : a, loser: aOut ? a : b, walkover: true }
      } else {
        match = { ...base, status: "ready", winner: undefined, loser: undefined, walkover: false }
      }
    }
    resolved.set(node.key, match)
  }

  const matches = [...resolved.values()]
  return { matches, byKey: resolved, conflicts }
}

/** True once a match can no longer change without a correction. */
export function isDecided(match: ResolvedMatch): boolean {
  return match.status === "completed" || match.status === "bye" || match.status === "void"
}

/** Entries that took part in at least one recorded result. */
export function entriesWithResults(state: BracketState): Set<EntryId> {
  const played = new Set<EntryId>()
  for (const result of Object.values(state.results)) {
    if (!result) continue
    played.add(result.participants[0])
    played.add(result.participants[1])
  }
  return played
}

export function hasAnyResult(state: BracketState): boolean {
  return Object.values(state.results).some(Boolean)
}
