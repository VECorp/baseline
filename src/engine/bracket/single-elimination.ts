/** Single elimination: the default bracket format. */
import {
  matchKey,
  type BracketKind,
  type BracketState,
  type EntryId,
  type MatchNode,
  type PlacementGroup,
  type PlacementResult,
  type Resolution,
  type ResolvedMatch,
  type SideSource,
} from "../types"
import type { BracketFormat, FormatOptions } from "./format"
import { isDecided } from "./resolve"
import { bracketSizeFor, seedOrder } from "./seeding"

function buildNodes(size: number, options: FormatOptions): MatchNode[] {
  const rounds = Math.log2(size)
  const nodes: MatchNode[] = []
  for (let round = 1; round <= rounds; round++) {
    const count = size / 2 ** round
    for (let position = 0; position < count; position++) {
      const sides: [SideSource, SideSource] =
        round === 1
          ? [
              { kind: "slot", slot: 2 * position },
              { kind: "slot", slot: 2 * position + 1 },
            ]
          : [
              { kind: "winner", from: matchKey("W", round - 1, 2 * position) },
              { kind: "winner", from: matchKey("W", round - 1, 2 * position + 1) },
            ]
      nodes.push({ key: matchKey("W", round, position), bracket: "W", round, position, sides })
    }
  }
  // A 3rd-place match needs two semifinals.
  if (options.thirdPlace && size >= 4) {
    nodes.push({
      key: matchKey("P3", rounds, 0),
      bracket: "P3",
      round: rounds,
      position: 0,
      sides: [
        { kind: "loser", from: matchKey("W", rounds - 1, 0) },
        { kind: "loser", from: matchKey("W", rounds - 1, 1) },
      ],
    })
  }
  return nodes
}

/**
 * Human round names: Final, Semifinals, Quarterfinals, then "Round of N".
 * An earlier first round that contains byes is called "Round 1", since
 * "Round of 32" would be misleading with, say, 20 entrants.
 */
function roundLabel(bracket: BracketKind, round: number, size: number, entryCount?: number): string {
  if (bracket === "P3") return "3rd place"
  const remaining = Math.log2(size) - round
  if (remaining === 0) return "Final"
  if (remaining === 1) return "Semifinals"
  if (remaining === 2) return "Quarterfinals"
  if (round === 1 && entryCount !== undefined && entryCount < size) return "Round 1"
  return `Round of ${2 ** (remaining + 1)}`
}

function bySeed(state: BracketState) {
  return (a: EntryId, b: EntryId) =>
    (state.seeds[a] ?? Number.MAX_SAFE_INTEGER) - (state.seeds[b] ?? Number.MAX_SAFE_INTEGER) ||
    (a < b ? -1 : a > b ? 1 : 0)
}

/**
 * Standings. 1st and 2nd come from the final; 3rd and 4th from the 3rd-place
 * match when there is one, otherwise the semifinal losers tie for 3rd. Losers
 * of each earlier round tie, numbered by how many entrants actually got
 * further (with 6 entrants, round-1 losers tie for 5th-6th). Byes and void
 * matches place nobody. A loser is placed as soon as they're out, before the
 * rest of their round is played.
 */
function placements(state: BracketState, resolution: Resolution): PlacementResult {
  const rounds = Math.log2(state.size)
  const mainRound = (round: number) => resolution.matches.filter((m) => m.bracket === "W" && m.round === round)
  const thirdPlace = resolution.matches.find((m) => m.bracket === "P3")
  const sortBySeed = bySeed(state)
  const groups: PlacementGroup[] = []

  const final = mainRound(rounds)[0]
  if (final && isDecided(final) && final.winner) groups.push({ place: 1, entries: [final.winner] })

  for (let round = rounds; round >= 1; round--) {
    const matches = mainRound(round)
    // Everyone who wins a match in this round finishes above its losers.
    const place = matches.filter((m) => m.status !== "void").length + 1
    const losers = matches
      .filter(isDecided)
      .map((m) => m.loser)
      .filter((e): e is EntryId => Boolean(e))
    if (losers.length === 0) continue

    if (thirdPlace && round === rounds - 1) {
      if (!isDecided(thirdPlace)) continue
      if (thirdPlace.winner) groups.push({ place, entries: [thirdPlace.winner] })
      if (thirdPlace.loser) groups.push({ place: thirdPlace.winner ? place + 1 : place, entries: [thirdPlace.loser] })
      continue
    }
    // Matches that will produce a loser: not byes, not empty, no side already known to be empty.
    const span = matches.filter(
      (m) => m.status !== "void" && m.status !== "bye" && m.sides.every((s) => s !== null)
    ).length
    groups.push({ place, entries: losers.sort(sortBySeed), ...(span > losers.length ? { span } : {}) })
  }

  groups.sort((a, b) => a.place - b.place)
  const complete = resolution.matches.every((m: ResolvedMatch) => isDecided(m))
  return { complete, groups }
}

export const singleElimination: BracketFormat = {
  id: "single_elim",
  sizeFor: bracketSizeFor,
  slotLabels: seedOrder,
  buildNodes,
  placements,
  roundLabel,
}
