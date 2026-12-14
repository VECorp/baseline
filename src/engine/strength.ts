/**
 * Player strength for seeding and team balancing.
 *
 * A profile prior (0..1) comes from profile attributes, each mapped onto a
 * FIXED range so an attribute that is flat across a pool just adds a constant
 * (instead of being blown up the way a pool z-score would be). The prior sets
 * where a player's Baseline Rating starts (rating.ts); once they've played,
 * their rating from results is their strength.
 */
import { startingRating, type RatingState } from "./rating"
import { EngineError, type UserId, type Warning } from "./types"

export type AttrKey = "skill" | "experience"
export const ATTR_KEYS: readonly AttrKey[] = ["skill", "experience"]

export interface MatchmakingConfig {
  /** Admin importance per attribute (any non-negative scale, typically 0-5). */
  weights: Record<AttrKey, number>
}

/** Experience counts up to this many years; log2(1 + years) makes the first years count most. */
export const EXPERIENCE_CAP_YEARS = 20

const EXPERIENCE_RANGE: [number, number] = [0, Math.log2(1 + EXPERIENCE_CAP_YEARS)]

export interface ProfileInput {
  userId: UserId
  /** 0-based position in the ordered ranks, or null if unset. */
  skillRank: number | null
  /** How many ranks there are. */
  skillLevels: number
  /** The year the player started playing. */
  debutYear: number | null
  /** ISO date, YYYY-MM-DD; a debut year before it is impossible. */
  birthDate: string | null
}

export interface ProfileScore {
  userId: UserId
  /** Weighted profile score, 0..1 (0.5 when nothing usable is known). */
  prior: number
  /** Where their Baseline Rating starts, on the 1-16 scale. */
  rating: number
  /** How unsure that start is, in rating points (wider without an NTRP level). */
  deviation: number
  /** Each attribute's normalized contribution, 0..1, for attributes that were used. */
  normalized: Partial<Record<AttrKey, number>>
  /** Weighted attributes that had no (valid) value. */
  missing: AttrKey[]
  warnings: Warning[]
}

export interface Strength {
  userId: UserId
  /** Seeding strength: the Baseline Rating (1-16). */
  value: number
  /** Where the profile alone would put them. */
  profileRating: number
  ratedMatches: number
  missing: AttrKey[]
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return null
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
}

export function yearsOfExperience(debutYear: number, asOf: Date): number {
  return Math.max(0, asOf.getUTCFullYear() - debutYear)
}

/** Experience on the log scale used for strength. */
export function experienceScale(years: number): number {
  return Math.log2(1 + Math.max(0, years))
}

const scaled = (value: number, [lo, hi]: [number, number]) => clamp01((value - lo) / (hi - lo))

function validateConfig(config: MatchmakingConfig) {
  for (const key of ATTR_KEYS) {
    const weight = config.weights[key]
    if (!Number.isFinite(weight) || weight < 0) {
      throw new EngineError("INVALID_INPUT", `Matchmaking weight for ${key} must be a non-negative number`)
    }
  }
}

/** Scores one player's profile. */
export function profileScore(player: ProfileInput, config: MatchmakingConfig, asOf: Date): ProfileScore {
  validateConfig(config)
  const warnings: Warning[] = []
  if (player.birthDate && !parseIsoDate(player.birthDate)) {
    warnings.push({ code: "INVALID_BIRTH_DATE", message: `Unreadable birth date for ${player.userId}` })
  }

  const raw: Partial<Record<AttrKey, number>> = {}
  if (player.skillRank !== null) {
    if (!Number.isInteger(player.skillRank) || player.skillRank < 0 || player.skillRank >= player.skillLevels) {
      warnings.push({ code: "INVALID_SKILL", message: `Skill rank out of range for ${player.userId}` })
    } else {
      raw.skill = player.skillRank
    }
  }
  if (player.debutYear !== null) {
    const birthYear = player.birthDate ? parseIsoDate(player.birthDate)?.year : undefined
    if (player.debutYear > asOf.getUTCFullYear() || (birthYear !== undefined && player.debutYear < birthYear)) {
      warnings.push({
        code: "INVALID_DEBUT_YEAR",
        message: `Debut year ${player.debutYear} is impossible for ${player.userId}`,
      })
    } else {
      raw.experience = experienceScale(yearsOfExperience(player.debutYear, asOf))
    }
  }

  const normalized: Partial<Record<AttrKey, number>> = {}
  const missing: AttrKey[] = []
  let weightedSum = 0
  let totalWeight = 0
  for (const key of ATTR_KEYS) {
    const weight = config.weights[key]
    if (weight === 0) continue
    const value = raw[key]
    if (value === undefined || !Number.isFinite(value)) {
      missing.push(key)
      continue
    }
    const range: [number, number] = key === "skill" ? [0, Math.max(1, player.skillLevels - 1)] : EXPERIENCE_RANGE
    // A single rank says nothing about skill.
    const score = key === "skill" && player.skillLevels <= 1 ? 0.5 : scaled(value, range)
    normalized[key] = score
    weightedSum += weight * score
    totalWeight += weight
  }
  if (missing.length > 0) {
    warnings.push({
      code: "INCOMPLETE_PROFILE",
      message: `Missing ${missing.join(", ")} for ${player.userId}`,
      details: { missing },
    })
  }

  const prior = totalWeight > 0 ? weightedSum / totalWeight : 0.5
  const start = startingRating(prior, raw.skill !== undefined)
  return { userId: player.userId, prior, ...start, normalized, missing, warnings }
}

/** Scores players for seeding: their Baseline Rating once they've played, else where their profile starts them. */
export function scorePlayers(
  players: readonly ProfileInput[],
  config: MatchmakingConfig,
  asOf: Date,
  ratings: ReadonlyMap<UserId, Pick<RatingState, "rating" | "matches">> = new Map()
): Strength[] {
  return players.map((player) => {
    const profile = profileScore(player, config, asOf)
    const rating = ratings.get(player.userId)
    const rated = rating !== undefined && rating.matches > 0
    return {
      userId: player.userId,
      value: rated ? rating.rating : profile.rating,
      profileRating: profile.rating,
      ratedMatches: rating?.matches ?? 0,
      missing: profile.missing,
    }
  })
}

/** A team's strength is the mean of its members' strengths. */
export function teamStrength(memberStrengths: readonly number[]): number {
  if (memberStrengths.length === 0) return 0
  return memberStrengths.reduce((sum, v) => sum + v, 0) / memberStrengths.length
}
