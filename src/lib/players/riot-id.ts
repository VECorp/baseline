// Riot IDs: "GameName#TAG", the name players add each other by in League of Legends.
// Riot's rules: the game name is 3 to 16 characters, the tagline 3 to 5 letters or numbers.
import { z } from "zod"

import { opggRegion } from "@/lib/riot/regions"

const RIOT_ID_RE = /^([^#]{3,16})#([\p{L}\p{N}]{3,5})$/u

/** Tidies what people type: no spaces at the ends or around the "#", and single spaces inside the name. */
export function normalizeRiotId(value: string) {
  return value
    .trim()
    .replace(/\s*#\s*/, "#")
    .replace(/\s+/g, " ")
}

export const riotIdSchema = z
  .string({ error: "Enter your Riot ID" })
  .transform(normalizeRiotId)
  .pipe(
    z
      .string()
      .min(1, "Enter your Riot ID")
      .regex(RIOT_ID_RE, "Use your full Riot ID, e.g. Faker#KR1: a 3-16 character name, #, and a 3-5 character tag")
  )

/**
 * Their OP.GG page, built from the Riot ID, on their server (from Riot's API; NA until it's
 * known). Just a link: nothing is pulled from OP.GG.
 */
export function opggUrl(riotId: string, platform: string | null = null) {
  const parts = splitRiotId(normalizeRiotId(riotId))
  if (!parts) return null
  return `https://op.gg/summoners/${opggRegion(platform)}/${encodeURIComponent(`${parts.gameName}-${parts.tagLine}`)}`
}

/** The two halves of a valid Riot ID. */
export function splitRiotId(riotId: string) {
  const [, gameName, tagLine] = RIOT_ID_RE.exec(riotId) ?? []
  return gameName ? { gameName, tagLine } : null
}
