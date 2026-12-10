import { describe, expect, it } from "vitest"

import { gameInputSchema, type GameFormInput } from "./game-input"
import { TENNIS } from "./tennis"

const tennis = TENNIS

function issues(input: GameFormInput) {
  const result = gameInputSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)
}

describe("game input", () => {
  it("accepts tennis' starting settings as-is", () => {
    expect(issues(tennis)).toEqual([])
  })

  it("starts with the NTRP ratings, lowest first, and both hands", () => {
    expect(tennis.skillLevels.map((l) => l.label)).toEqual(["2.5", "3.0", "3.5", "4.0", "4.5", "5.0+"])
    expect(tennis.positions).toEqual(["Right-handed", "Left-handed"])
  })

  it("plays Singles and Doubles, each on Hard, Clay and Grass", () => {
    expect(tennis.formats.map((f) => [f.name, f.teamSize])).toEqual([
      ["Singles", 1],
      ["Doubles", 2],
    ])
    expect(tennis.modes.map((m) => [m.name, m.formatKeys])).toEqual([
      ["Hard", ["Singles", "Doubles"]],
      ["Clay", ["Singles", "Doubles"]],
      ["Grass", ["Singles", "Doubles"]],
    ])
  })

  it("only lets a surface refer to the game's formats", () => {
    const input = { ...tennis, modes: [{ ...tennis.modes[1], formatKeys: ["Doubles", "Triples"] }] }
    expect(issues(input)).toEqual(["modes.0.formatKeys: Pick formats from this list"])
  })

  it("needs at least one format per surface, and unique surface names", () => {
    const input = {
      ...tennis,
      modes: [
        { ...tennis.modes[0], formatKeys: [] },
        { ...tennis.modes[1], name: "hard" },
      ],
    }
    expect(issues(input)).toEqual([
      "modes.0.formatKeys: Pick at least one format",
      "modes.1.name: Court surface names must be unique",
    ])
  })

  it("needs unique format keys, so surfaces can't point at two formats at once", () => {
    const input = { ...tennis, formats: tennis.formats.map((f) => ({ ...f, key: "same" })), modes: [] }
    expect(issues(input)).toEqual(["formats.1.key: Duplicate format key"])
  })

  it("needs unique format names and ratings, whatever their case", () => {
    const input = {
      ...tennis,
      formats: [...tennis.formats, { ...tennis.formats[0], key: "copy", name: "SINGLES" }],
      skillLevels: [...tennis.skillLevels, { label: "3.0" }],
    }
    expect(issues(input)).toEqual([
      "formats.2.name: Format names must be unique",
      "skillLevels.6.label: Ratings must be unique",
    ])
  })

  it("asks team formats to allow solo sign-ups, teams, or both", () => {
    const input = { ...tennis, formats: tennis.formats.map((f) => ({ ...f, allowSolo: false, allowTeams: false })) }
    expect(issues(input)).toEqual(["formats.1.allowTeams: Allow solo sign-ups, teams, or both"])
  })

  it("keeps accounts 13+ and asks for at least two ratings", () => {
    expect(issues({ ...tennis, minAge: 12, skillLevels: [{ label: "3.0" }] })).toEqual([
      "minAge: Baseline accounts are 13+",
      "skillLevels: Add at least two ratings",
    ])
  })

  it("keeps matchmaking weights between 0 and 5", () => {
    expect(issues({ ...tennis, matchmaking: { weights: { skill: 6, experience: -1 } } })).toHaveLength(2)
  })

  it("treats an empty description as none", () => {
    const parsed = gameInputSchema.parse({ ...tennis, modes: [{ ...tennis.modes[0], description: "  " }] })
    expect(parsed.modes[0].description).toBeNull()
  })
})
