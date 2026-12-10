import fc from "fast-check"
import { describe, expect, it } from "vitest"
import {
  blendStrength,
  EXPERIENCE_CAP_YEARS,
  experienceScale,
  profileScore,
  scorePlayers,
  teamStrength,
  yearsOfExperience,
  type MatchmakingConfig,
  type ProfileInput,
} from "./strength"

const asOf = new Date("2026-10-30T12:00:00Z")

const player = (overrides: Partial<ProfileInput> = {}): ProfileInput => ({
  userId: "u1",
  skillRank: 1,
  skillLevels: 3,
  debutYear: 2020,
  birthDate: "1996-05-01",
  ...overrides,
})

const config = (weights: Partial<MatchmakingConfig["weights"]> = {}): MatchmakingConfig => ({
  weights: { skill: 5, experience: 3, ...weights },
})

describe("profileScore", () => {
  it("maps each attribute onto a fixed range", () => {
    const score = profileScore(player({ skillRank: 2 }), config({ experience: 0 }), asOf)
    expect(score.normalized.skill).toBe(1)
    expect(score.prior).toBe(1)
    expect(score.rating).toBe(1400)
    const lowest = profileScore(player({ skillRank: 0 }), config({ experience: 0 }), asOf)
    expect(lowest.prior).toBe(0)
    expect(lowest.rating).toBe(600)
  })

  it("an attribute that is flat across players does not change their order", () => {
    const strong = player({ userId: "a", skillRank: 2, debutYear: 2018 })
    const weak = player({ userId: "b", skillRank: 0, debutYear: 2018 })
    const order = (cfg: MatchmakingConfig) =>
      [strong, weak].map((p) => profileScore(p, cfg, asOf).prior).map((v, i, all) => v > all[1 - i])
    expect(order(config({ experience: 5 }))).toEqual(order(config({ experience: 0 })))
  })

  it("small differences stay small (no pool-relative stretching)", () => {
    const ranksOnly = config({ experience: 0 })
    const a = profileScore(player({ skillRank: 3, skillLevels: 8 }), ranksOnly, asOf)
    const b = profileScore(player({ skillRank: 4, skillLevels: 8 }), ranksOnly, asOf)
    expect(b.prior - a.prior).toBeCloseTo(1 / 7)
  })

  it("is invariant to scaling all weights", () => {
    const p = player()
    const base = config({ skill: 2, experience: 1 })
    const scaled = config({ skill: 20, experience: 10 })
    expect(profileScore(p, scaled, asOf).prior).toBeCloseTo(profileScore(p, base, asOf).prior, 12)
  })

  it("caps experience, so veterans don't run away with it", () => {
    const experienceOnly = config({ skill: 0, experience: 1 })
    const capped = profileScore(player({ debutYear: 2026 - EXPERIENCE_CAP_YEARS }), experienceOnly, asOf)
    expect(capped.normalized.experience).toBe(1)
    const beyond = profileScore(player({ debutYear: 1990, birthDate: "1980-01-01" }), experienceOnly, asOf)
    expect(beyond.normalized.experience).toBe(1)
    expect(profileScore(player({ debutYear: 2026 }), experienceOnly, asOf).normalized.experience).toBe(0)
  })

  it("skips missing attributes from the mean and reports them", () => {
    const score = profileScore(player({ debutYear: null }), config(), asOf)
    expect(score.missing).toEqual(["experience"])
    expect(score.prior).toBe(0.5) // only rank (1 of 0..2) counted
    expect(score.warnings.map((w) => w.code)).toContain("INCOMPLETE_PROFILE")
  })

  it("ignores attributes weighted 0, even when missing", () => {
    const score = profileScore(player({ debutYear: null }), config({ experience: 0 }), asOf)
    expect(score.missing).toEqual([])
    expect(score.normalized).toEqual({ skill: 0.5 })
  })

  it("is neutral when nothing usable is weighted", () => {
    const zero = config({ skill: 0, experience: 0 })
    expect(profileScore(player(), zero, asOf).prior).toBe(0.5)
    expect(profileScore(player(), zero, asOf).rating).toBe(1000)
    const allMissing = profileScore(player({ skillRank: null, debutYear: null }), config(), asOf)
    expect(allMissing.prior).toBe(0.5)
    expect(allMissing.missing).toEqual(["skill", "experience"])
  })

  it("rejects impossible debut years", () => {
    const future = profileScore(player({ debutYear: 2030 }), config(), asOf)
    expect(future.missing).toContain("experience")
    expect(future.warnings.map((w) => w.code)).toContain("INVALID_DEBUT_YEAR")
    const beforeBirth = profileScore(player({ debutYear: 1990, birthDate: "1996-05-01" }), config(), asOf)
    expect(beforeBirth.warnings.map((w) => w.code)).toContain("INVALID_DEBUT_YEAR")
  })

  it("rejects ranks out of range and unreadable birth dates", () => {
    const outOfRange = profileScore(player({ skillRank: 3 }), config(), asOf)
    expect(outOfRange.missing).toContain("skill")
    expect(outOfRange.warnings.map((w) => w.code)).toContain("INVALID_SKILL")
    const unreadable = profileScore(player({ birthDate: "someday" }), config(), asOf)
    expect(unreadable.warnings.map((w) => w.code)).toContain("INVALID_BIRTH_DATE")
  })

  it("treats a single rank as no information", () => {
    expect(profileScore(player({ skillRank: 0, skillLevels: 1 }), config({ experience: 0 }), asOf).prior).toBe(0.5)
  })

  it("rejects negative or missing weights", () => {
    expect(() => profileScore(player(), config({ experience: -1 }), asOf)).toThrow(/non-negative/)
    expect(() => profileScore(player(), config({ skill: Number.NaN }), asOf)).toThrow(/non-negative/)
  })

  it("never rates a higher rank lower, all else equal", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 10 }),
        fc.nat(),
        fc.nat(5),
        fc.nat(5),
        fc.integer({ min: 2000, max: 2026 }),
        (levels, seed, skillWeight, experienceWeight, debutYear) => {
          const low = seed % (levels - 1)
          const cfg = config({ skill: skillWeight, experience: experienceWeight })
          const a = profileScore(player({ skillRank: low, skillLevels: levels, debutYear }), cfg, asOf)
          const b = profileScore(player({ skillRank: low + 1, skillLevels: levels, debutYear }), cfg, asOf)
          expect(b.prior).toBeGreaterThanOrEqual(a.prior)
          for (const score of [a, b]) {
            expect(score.prior).toBeGreaterThanOrEqual(0)
            expect(score.prior).toBeLessThanOrEqual(1)
            expect(score.rating).toBeGreaterThanOrEqual(600)
            expect(score.rating).toBeLessThanOrEqual(1400)
          }
        }
      )
    )
  })
})

describe("helpers", () => {
  it("experience counts the first years most", () => {
    expect(experienceScale(0)).toBe(0)
    expect(experienceScale(1)).toBe(1)
    expect(experienceScale(3)).toBe(2)
    expect(experienceScale(1) - experienceScale(0)).toBeGreaterThan(experienceScale(11) - experienceScale(10))
  })

  it("counts years of experience from the debut year, never below 0", () => {
    expect(yearsOfExperience(2020, asOf)).toBe(6)
    expect(yearsOfExperience(2026, asOf)).toBe(0)
    expect(yearsOfExperience(2030, asOf)).toBe(0)
  })

  it("blendStrength gives results half the weight after 6 matches", () => {
    expect(blendStrength(1200, null)).toEqual({ value: 1200, alpha: 0 })
    expect(blendStrength(1200, { rating: 1000, matches: 6 })).toEqual({ value: 1100, alpha: 0.5 })
    expect(blendStrength(1200, { rating: 1000, matches: 30 }).alpha).toBeGreaterThan(0.8)
  })

  it("teamStrength is the mean", () => {
    expect(teamStrength([1000, 1200])).toBe(1100)
    expect(teamStrength([])).toBe(0)
  })
})

describe("scorePlayers", () => {
  it("does not depend on input order", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            skill: fc.integer({ min: 0, max: 7 }),
            debut: fc.option(fc.integer({ min: 2009, max: 2026 })),
          }),
          { minLength: 1, maxLength: 12 }
        ),
        (rows) => {
          const players = rows.map((r, i) =>
            player({ userId: `u${i}`, skillRank: r.skill, skillLevels: 8, debutYear: r.debut })
          )
          const cfg = config({ experience: 2 })
          const forward = new Map(scorePlayers(players, cfg, asOf).map((s) => [s.userId, s.value]))
          const backward = new Map(scorePlayers([...players].reverse(), cfg, asOf).map((s) => [s.userId, s.value]))
          expect(backward).toEqual(forward)
        }
      )
    )
  })

  it("blends in Elo ratings", () => {
    const [scored] = scorePlayers(
      [player({ userId: "u1" })],
      config(),
      asOf,
      new Map([["u1", { rating: 900, matches: 6 }]])
    )
    expect(scored.alpha).toBe(0.5)
    expect(scored.value).toBeCloseTo((scored.profileRating + 900) / 2)
    expect(scored.ratedMatches).toBe(6)
  })
})
