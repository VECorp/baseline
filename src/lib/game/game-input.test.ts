import { describe, expect, it } from "vitest"

import { gameInputSchema, type GameFormInput } from "./game-input"
import { LEAGUE_OF_LEGENDS } from "./league-of-legends"

const league = LEAGUE_OF_LEGENDS

function issues(input: GameFormInput) {
  const result = gameInputSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)
}

describe("game input", () => {
  it("accepts League of Legends' starting settings as-is", () => {
    expect(issues(league)).toEqual([])
  })

  it("starts with every ranked tier, lowest first, and the five roles plus Fill", () => {
    expect(league.skillLevels.map((l) => l.label)).toEqual([
      "Iron",
      "Bronze",
      "Silver",
      "Gold",
      "Platinum",
      "Emerald",
      "Diamond",
      "Master+",
    ])
    expect(league.positions).toEqual(["Top", "Jungle", "Mid", "ADC", "Support", "Fill"])
  })

  it("plays Summoner's Rift 5v5 only, and ARAM in every format", () => {
    expect(league.formats.map((f) => [f.name, f.teamSize])).toEqual([
      ["1v1", 1],
      ["2v2", 2],
      ["3v3", 3],
      ["5v5", 5],
    ])
    expect(league.modes.map((m) => [m.name, m.formatKeys])).toEqual([
      ["ARAM", ["1v1", "2v2", "3v3", "5v5"]],
      ["Summoner's Rift", ["5v5"]],
    ])
  })

  it("only lets a mode refer to the game's formats", () => {
    const input = { ...league, modes: [{ ...league.modes[1], formatKeys: ["5v5", "7v7"] }] }
    expect(issues(input)).toEqual(["modes.0.formatKeys: Pick formats from this list"])
  })

  it("needs at least one format per mode, and unique mode names", () => {
    const input = {
      ...league,
      modes: [
        { ...league.modes[0], formatKeys: [] },
        { ...league.modes[1], name: "aram" },
      ],
    }
    expect(issues(input)).toEqual([
      "modes.0.formatKeys: Pick at least one format",
      "modes.1.name: Mode names must be unique",
    ])
  })

  it("needs unique format keys, so modes can't point at two formats at once", () => {
    const input = { ...league, formats: league.formats.map((f) => ({ ...f, key: "same" })), modes: [] }
    expect(issues(input)).toEqual([
      "formats.1.key: Duplicate format key",
      "formats.2.key: Duplicate format key",
      "formats.3.key: Duplicate format key",
    ])
  })

  it("needs unique format names and ranks, whatever their case", () => {
    const input = {
      ...league,
      formats: [...league.formats, { ...league.formats[0], key: "copy", name: "1V1" }],
      skillLevels: [...league.skillLevels, { label: "gold" }],
    }
    expect(issues(input)).toEqual([
      "formats.4.name: Format names must be unique",
      "skillLevels.8.label: Ranks must be unique",
    ])
  })

  it("asks team formats to allow solo sign-ups, teams, or both", () => {
    const input = { ...league, formats: league.formats.map((f) => ({ ...f, allowSolo: false, allowTeams: false })) }
    expect(issues(input)).toEqual([
      "formats.1.allowTeams: Allow solo sign-ups, teams, or both",
      "formats.2.allowTeams: Allow solo sign-ups, teams, or both",
      "formats.3.allowTeams: Allow solo sign-ups, teams, or both",
    ])
  })

  it("keeps accounts 13+ and asks for at least two ranks", () => {
    expect(issues({ ...league, minAge: 12, skillLevels: [{ label: "Iron" }] })).toEqual([
      "minAge: Baseline accounts are 13+",
      "skillLevels: Add at least two ranks",
    ])
  })

  it("keeps matchmaking weights between 0 and 5", () => {
    expect(issues({ ...league, matchmaking: { weights: { skill: 6, experience: -1 } } })).toHaveLength(2)
  })

  it("treats an empty description as none", () => {
    const parsed = gameInputSchema.parse({ ...league, modes: [{ ...league.modes[0], description: "  " }] })
    expect(parsed.modes[0].description).toBeNull()
  })
})
