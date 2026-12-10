import type { CardTheme } from "./profile-input"
import type { RiotSummary } from "@/lib/riot/summary"

/** The player's League of Legends details. */
export type CardGame = {
  /** Ranked tier, e.g. "Gold". */
  rank: string
  /** Main role, e.g. "Jungle". */
  role: string | null
  /** The year they started playing. */
  debutYear: number
  /** "GameName#TAG", for adding them in the League client. */
  riotId: string | null
  /** Their real rank, record and champions from Riot, once fetched. */
  riot: RiotSummary | null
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
  /** Null until they've added their rank (an unfinished profile). */
  game: CardGame | null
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
