/**
 * Player strength for seeding and team balancing.
 *
 * A profile prior (0..1) comes from profile attributes, each mapped onto a
 * FIXED range so an attribute that is flat across a pool just adds a constant
 * (instead of being blown up the way a pool z-score would be). As a player
 * accumulates rated matches, their Elo rating blends in:
 *
 *   strength = (1 - a) * profileRating + a * elo,  a = n / (n + 6)
 */
import type { RatingState } from "./elo"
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

/** Matches needed for results to carry half the weight of the blended strength. */
export const RESULTS_HALF_WEIGHT_MATCHES = 6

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
  /** The prior on the Elo scale: 600..1400. */
  rating: number
  /** Each attribute's normalized contribution, 0..1, for attributes that were used. */
  normalized: Partial<Record<AttrKey, number>>
  /** Weighted attributes that had no (valid) value. */
  missing: AttrKey[]
  warnings: Warning[]
}

export interface Strength {
  userId: UserId
  /** Seeding strength on the Elo scale. */
  value: number
  profileRating: number
  /** How much of `value` comes from results (0..1). */
  alpha: number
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

export function profileRatingFromPrior(prior: number): number {
  return 1000 + 800 * (prior - 0.5)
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
  return { userId: player.userId, prior, rating: profileRatingFromPrior(prior), normalized, missing, warnings }
}

/** Blends a profile rating with an Elo rating: results get weight n / (n + halfWeightMatches). */
export function blendStrength(
  profileRating: number,
  rating: RatingState | null | undefined,
  halfWeightMatches = RESULTS_HALF_WEIGHT_MATCHES
): { value: number; alpha: number } {
  if (!rating || rating.matches <= 0) return { value: profileRating, alpha: 0 }
  const alpha = rating.matches / (rating.matches + halfWeightMatches)
  return { value: (1 - alpha) * profileRating + alpha * rating.rating, alpha }
}

/** Scores players for seeding, blending in Elo ratings where available. */
export function scorePlayers(
  players: readonly ProfileInput[],
  config: MatchmakingConfig,
  asOf: Date,
  ratings: ReadonlyMap<UserId, RatingState> = new Map()
): Strength[] {
  return players.map((player) => {
    const profile = profileScore(player, config, asOf)
    const rating = ratings.get(player.userId)
    const blended = blendStrength(profile.rating, rating)
    return {
      userId: player.userId,
      value: blended.value,
      profileRating: profile.rating,
      alpha: blended.alpha,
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
