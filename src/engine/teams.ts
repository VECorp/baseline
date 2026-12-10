/**
 * Balanced teams from solo sign-ups, plus admin roster edits.
 *
 * 1. Partial pre-made teams that accept solo players are filled first
 *    (fewest missing spots, then earliest registered).
 * 2. Solo players who can't make a full team are the latest registered
 *    (first come, first served) and are left over for the admin.
 * 3. The rest form new teams: strongest first into the team with the lowest
 *    projected total, then pairwise swaps until team totals can't get closer.
 * Pre-made members never move; only engine-placed players are swapped.
 */
import { EngineError, fail, ok, type EntryId, type Result, type UserId, type Warning } from "./types"

export interface SoloPlayer {
  userId: UserId
  strength: number
  /** ISO timestamp, for first-come-first-served leftovers. */
  registeredAt: string
}

export interface PremadeTeam {
  entryId: EntryId
  members: Array<{ userId: UserId; strength: number }>
  /** The captain agreed to have open spots filled with solo players. */
  acceptSoloFill: boolean
  registeredAt: string
}

export interface TeamFormationInput {
  teamSize: number
  solos: SoloPlayer[]
  premade: PremadeTeam[]
}

export interface FormedTeam {
  /** The pre-made team's entry, or null for a team built from solo players. */
  entryId: EntryId | null
  members: UserId[]
  /** Members the engine placed (solo players). */
  added: UserId[]
  total: number
  /** The strongest member, e.g. to name an auto team "Team <name>". */
  topMember: UserId
}

export interface TeamFormation {
  teams: FormedTeam[]
  /** Solo players who couldn't make a full team (latest registered). */
  leftovers: UserId[]
  /** Pre-made teams still short of players. */
  unfilled: EntryId[]
  /** Unfilled teams that could be merged into one full team (never merged automatically). */
  mergeSuggestions: EntryId[][]
  /** Max minus min team total among teams that received solo players. */
  spread: number
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const EPSILON = 1e-9

export function formTeams(input: TeamFormationInput): TeamFormation {
  const { teamSize } = input
  if (!Number.isInteger(teamSize) || teamSize < 1) throw new EngineError("INVALID_INPUT", "Team size must be 1 or more")
  const allUsers = [
    ...input.solos.map((s) => s.userId),
    ...input.premade.flatMap((t) => t.members.map((m) => m.userId)),
  ]
  if (new Set(allUsers).size !== allUsers.length) {
    throw new EngineError("DUPLICATE_ENTRY", "A player can only be in one team or the solo pool")
  }
  for (const team of input.premade) {
    if (team.members.length === 0) throw new EngineError("TEAM_EMPTY", `Team ${team.entryId} has no members`)
    if (team.members.length > teamSize) {
      throw new EngineError("INVALID_INPUT", `Team ${team.entryId} has more than ${teamSize} players`)
    }
  }

  const strengthOf = new Map<UserId, number>()
  for (const solo of input.solos) strengthOf.set(solo.userId, solo.strength)
  for (const team of input.premade) for (const m of team.members) strengthOf.set(m.userId, m.strength)
  const strength = (id: UserId) => strengthOf.get(id)!

  // 1. Decide which partial teams can be completed, in priority order.
  const partials = input.premade
    .filter((t) => t.members.length < teamSize)
    .sort((a, b) =>
      a.members.length - b.members.length === 0
        ? compareText(a.registeredAt, b.registeredAt) || compareText(a.entryId, b.entryId)
        : b.members.length - a.members.length
    )
  let available = input.solos.length
  const toFill: PremadeTeam[] = []
  const unfilled: PremadeTeam[] = []
  for (const team of partials) {
    const missing = teamSize - team.members.length
    if (team.acceptSoloFill && available >= missing) {
      toFill.push(team)
      available -= missing
    } else {
      unfilled.push(team)
    }
  }

  // 2. Leftovers: the latest-registered solo players who can't make a full team.
  const byRegistration = [...input.solos].sort(
    (a, b) => compareText(a.registeredAt, b.registeredAt) || compareText(a.userId, b.userId)
  )
  const leftoverCount = available % teamSize
  const leftovers = byRegistration.slice(byRegistration.length - leftoverCount).map((s) => s.userId)
  const pool = byRegistration.slice(0, byRegistration.length - leftoverCount)

  const playerCount = pool.length + input.premade.reduce((sum, t) => sum + t.members.length, 0)
  const meanPlayer =
    playerCount === 0
      ? 0
      : (pool.reduce((sum, s) => sum + s.strength, 0) +
          input.premade.reduce((sum, t) => sum + t.members.reduce((s, m) => s + m.strength, 0), 0)) /
        playerCount
  const target = meanPlayer * teamSize

  interface Draft {
    entryId: EntryId | null
    fixed: UserId[]
    added: UserId[]
    capacity: number
  }
  const total = (d: Draft) => [...d.fixed, ...d.added].reduce((sum, id) => sum + strength(id), 0)
  const unassigned = new Map(pool.map((s) => [s.userId, s]))
  const takeClosest = (ideal: number): UserId => {
    let best: SoloPlayer | null = null
    for (const solo of unassigned.values()) {
      if (
        !best ||
        Math.abs(solo.strength - ideal) < Math.abs(best.strength - ideal) - EPSILON ||
        (Math.abs(Math.abs(solo.strength - ideal) - Math.abs(best.strength - ideal)) <= EPSILON &&
          (compareText(solo.registeredAt, best.registeredAt) || compareText(solo.userId, best.userId)) < 0)
      ) {
        best = solo
      }
    }
    unassigned.delete(best!.userId)
    return best!.userId
  }

  // 3. Fill the chosen partial teams: each open spot gets the solo player
  //    closest to what would bring the team to the average team total.
  const filled: Draft[] = toFill.map((team) => {
    const draft: Draft = {
      entryId: team.entryId,
      fixed: team.members.map((m) => m.userId),
      added: [],
      capacity: teamSize,
    }
    while (draft.fixed.length + draft.added.length < teamSize) {
      const open = teamSize - draft.fixed.length - draft.added.length
      draft.added.push(takeClosest((target - total(draft)) / open))
    }
    return draft
  })

  // 4. New teams from the remaining pool, strongest player first into the
  //    team with the lowest projected total.
  const remaining = [...unassigned.values()].sort((a, b) => b.strength - a.strength || compareText(a.userId, b.userId))
  const newTeams: Draft[] = Array.from({ length: Math.floor(remaining.length / teamSize) }, () => ({
    entryId: null,
    fixed: [],
    added: [],
    capacity: teamSize,
  }))
  remaining.forEach((solo, i) => {
    const rest = remaining.slice(i)
    const meanRest = rest.reduce((sum, s) => sum + s.strength, 0) / rest.length
    let best: Draft | null = null
    let bestProjected = Infinity
    for (const team of newTeams) {
      const open = team.capacity - team.added.length
      if (open === 0) continue
      const projected = total(team) + open * meanRest
      if (projected < bestProjected - EPSILON) {
        best = team
        bestProjected = projected
      }
    }
    best!.added.push(solo.userId)
  })

  // 5. Pairwise swaps of engine-placed players while they reduce the spread
  //    (sum of squared team totals; the mean is unchanged by swaps).
  const balanced = [...filled, ...newTeams]
  for (let pass = 0; pass < 200; pass++) {
    let improved = false
    for (let i = 0; i < balanced.length; i++) {
      for (let j = i + 1; j < balanced.length; j++) {
        const t1 = balanced[i]
        const t2 = balanced[j]
        for (let x = 0; x < t1.added.length; x++) {
          for (let y = 0; y < t2.added.length; y++) {
            const s1 = total(t1)
            const s2 = total(t2)
            const d = strength(t2.added[y]) - strength(t1.added[x])
            if (2 * d * (s1 - s2 + d) < -EPSILON) {
              const tmp = t1.added[x]
              t1.added[x] = t2.added[y]
              t2.added[y] = tmp
              improved = true
            }
          }
        }
      }
    }
    if (!improved) break
  }

  const toFormed = (draft: Draft): FormedTeam => {
    const members = [...draft.fixed, ...draft.added]
    const topMember = [...members].sort((a, b) => strength(b) - strength(a) || compareText(a, b))[0]
    return { entryId: draft.entryId, members, added: [...draft.added], total: total(draft), topMember }
  }
  const full = input.premade
    .filter((t) => t.members.length === teamSize)
    .map((t) => toFormed({ entryId: t.entryId, fixed: t.members.map((m) => m.userId), added: [], capacity: teamSize }))
  const teams = [...full, ...balanced.map(toFormed)]

  const totals = balanced.map(total)
  const spread = totals.length > 0 ? Math.max(...totals) - Math.min(...totals) : 0

  return {
    teams,
    leftovers,
    unfilled: unfilled.map((t) => t.entryId),
    mergeSuggestions: suggestMerges(unfilled, teamSize),
    spread,
  }
}

/** Pairs of short teams whose players would add up to exactly one full team. */
function suggestMerges(unfilled: PremadeTeam[], teamSize: number): EntryId[][] {
  const open = [...unfilled].sort((a, b) => b.members.length - a.members.length || compareText(a.entryId, b.entryId))
  const used = new Set<EntryId>()
  const suggestions: EntryId[][] = []
  for (const team of open) {
    if (used.has(team.entryId)) continue
    const partner = open.find(
      (other) => other !== team && !used.has(other.entryId) && other.members.length + team.members.length === teamSize
    )
    if (partner) {
      used.add(team.entryId)
      used.add(partner.entryId)
      suggestions.push([team.entryId, partner.entryId])
    }
  }
  return suggestions
}

export interface TeamRoster {
  entryId: EntryId
  members: UserId[]
}

export type RosterEdit = { op: "movePlayer"; user: UserId; to: EntryId } | { op: "swapPlayers"; a: UserId; b: UserId }

/**
 * Moves players between teams. Teams that have already played a match keep
 * their roster (it is part of the match history).
 */
export function applyRosterEdit(
  teams: readonly TeamRoster[],
  played: ReadonlySet<EntryId>,
  edit: RosterEdit,
  teamSize?: number
): Result<TeamRoster[]> {
  const next = teams.map((t) => ({ entryId: t.entryId, members: [...t.members] }))
  const teamOf = (user: UserId) => next.find((t) => t.members.includes(user))

  if (edit.op === "movePlayer") {
    const from = teamOf(edit.user)
    const to = next.find((t) => t.entryId === edit.to)
    if (!from) return fail("UNKNOWN_ENTRY", "That player isn't on a team")
    if (!to) return fail("UNKNOWN_ENTRY", "That team doesn't exist")
    if (from === to) return ok(next)
    for (const team of [from, to]) {
      if (played.has(team.entryId)) return fail("TEAM_HAS_PLAYED", "Teams that have already played keep their roster")
    }
    if (from.members.length === 1) return fail("TEAM_EMPTY", "That would leave a team with no players")
    from.members.splice(from.members.indexOf(edit.user), 1)
    to.members.push(edit.user)
  } else {
    const first = teamOf(edit.a)
    const second = teamOf(edit.b)
    if (!first || !second) return fail("UNKNOWN_ENTRY", "Both players need to be on a team")
    if (first === second) return ok(next)
    for (const team of [first, second]) {
      if (played.has(team.entryId)) return fail("TEAM_HAS_PLAYED", "Teams that have already played keep their roster")
    }
    first.members[first.members.indexOf(edit.a)] = edit.b
    second.members[second.members.indexOf(edit.b)] = edit.a
  }

  const warnings: Warning[] = []
  if (teamSize !== undefined) {
    const off = next.filter((t) => t.members.length !== teamSize).map((t) => t.entryId)
    if (off.length > 0) {
      warnings.push({
        code: "TEAM_SIZE_MISMATCH",
        message: `Some teams don't have ${teamSize} players`,
        details: { teams: off },
      })
    }
  }
  return ok(next, warnings)
}
