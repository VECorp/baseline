import { resolve, roundLabel, type BracketState, type MatchKey } from "@/engine"

function roundPrefix(name: string, round: number) {
  if (name === "Semifinals") return "SF"
  if (name === "Quarterfinals") return "QF"
  const of = /Round of (\d+)/.exec(name)
  return of ? `R${of[1]} ·` : `R${round} ·`
}

/**
 * Short labels for every match: "QF 2", "SF 1", "Final", "R16 · 3", "3rd
 * place". Only playable matches are numbered within a round, so first-round
 * byes don't leave gaps ("R1 · 1, R1 · 2" rather than "R1 · 2, R1 · 6").
 */
export function matchLabels(state: BracketState): Map<MatchKey, string> {
  const labels = new Map<MatchKey, string>()
  const counters = new Map<string, number>()
  const ordered = [...resolve(state).matches].sort(
    (a, b) => a.bracket.localeCompare(b.bracket) || a.round - b.round || a.position - b.position
  )
  for (const m of ordered) {
    if (m.bracket === "P3") {
      labels.set(m.key, "3rd place")
      continue
    }
    const name = roundLabel(state, m.bracket, m.round)
    if (name === "Final") {
      labels.set(m.key, "Final")
      continue
    }
    if (m.status === "bye" || m.status === "void") {
      labels.set(m.key, "Bye")
      continue
    }
    const round = `${m.bracket}:${m.round}`
    const n = (counters.get(round) ?? 0) + 1
    counters.set(round, n)
    labels.set(m.key, `${roundPrefix(name, m.round)} ${n}`)
  }
  return labels
}

export function shortLabelFor(state: BracketState, key: MatchKey) {
  return matchLabels(state).get(key) ?? key
}
