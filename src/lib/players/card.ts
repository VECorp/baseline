import type { CardTheme } from "./profile-input"

/** The player's tennis details. */
export type CardGame = {
  /** NTRP rating, e.g. "3.5". */
  rank: string
  /** The hand they play with, e.g. "Left-handed". */
  role: string | null
  /** "One-handed" or "Two-handed". */
  backhand: string | null
  /** The year they started playing. */
  debutYear: number
}

export type CardStats = {
  wins: number
  losses: number
  tournaments: number
  titles: number
  winningsCents: number
  /** The last few counted results, most recent first (true = won). */
  form: boolean[]
  /** The current run of wins or losses, if they've played. */
  streak: { won: boolean; length: number } | null
}

/** How many recent results cards show. */
export const FORM_LENGTH = 5

/**
 * A player's recent form (most recent first) and the run they're on now, from
 * their counted results oldest first (true = won).
 */
export function formAndStreak(results: boolean[]): Pick<CardStats, "form" | "streak"> {
  const last = results.at(-1)
  if (last === undefined) return { form: [], streak: null }
  let length = 0
  while (length < results.length && results[results.length - 1 - length] === last) length++
  return { form: results.slice(-FORM_LENGTH).reverse(), streak: { won: last, length } }
}

export type PlayerCardData = {
  handle: string
  fullName: string
  nickname: string | null
  photoUrl: string | null
  theme: CardTheme
  bio: string | null
  age: number
  hometown: string | null
  /** Null until they've added their rating (an unfinished profile). */
  game: CardGame | null
  /** An admin approved them; until then the card says they're waiting for approval. */
  approved: boolean
  /** Date of the player's first tournament on Baseline, if any. */
  platformDebut: Date | null
  stats: CardStats
  badges: { key: string; label: string; description: string }[]
}

export function winRate(stats: Pick<CardStats, "wins" | "losses">) {
  const played = stats.wins + stats.losses
  return played ? stats.wins / played : null
}

/** Years of experience as of `currentYear`. */
export function yearsSince(debutYear: number, currentYear: number) {
  return Math.max(0, currentYear - debutYear)
}
