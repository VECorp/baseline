import { describe, expect, it } from "vitest"

import { generateBracket, resolve, type BracketState } from "@/engine"
import { matchLabels } from "./match-labels"

function bracket(entries: number, thirdPlace = false): BracketState {
  const result = generateBracket(
    Array.from({ length: entries }, (_, i) => ({ id: `e${i + 1}`, strength: entries - i })),
    { thirdPlace, draw: "strict", rngSeed: 1 }
  )
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

describe("matchLabels", () => {
  it("numbers only playable first-round matches, so byes leave no gaps", () => {
    const state = bracket(11, true)
    const labels = matchLabels(state)
    const firstRound = resolve(state)
      .matches.filter((m) => m.bracket === "W" && m.round === 1)
      .sort((a, b) => a.position - b.position)
    const playable = firstRound.filter((m) => m.status !== "bye").map((m) => labels.get(m.key))
    expect(playable).toEqual(["R1 · 1", "R1 · 2", "R1 · 3"])
    expect(firstRound.filter((m) => m.status === "bye").map((m) => labels.get(m.key))).toEqual(Array(5).fill("Bye"))
  })

  it("names the later rounds", () => {
    const labels = [...matchLabels(bracket(11, true)).values()]
    expect(labels).toEqual(expect.arrayContaining(["QF 1", "QF 4", "SF 1", "SF 2", "Final", "3rd place"]))
  })

  it("uses round-of names when the first round is full", () => {
    const labels = [...matchLabels(bracket(16)).values()]
    expect(labels.filter((l) => l.startsWith("R16"))).toHaveLength(8)
    expect(labels).toContain("R16 · 8")
  })
})
