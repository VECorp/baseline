import "server-only"

import { env } from "@/lib/env"
import { DEFAULT_PLATFORM, isKnownPlatform } from "@/lib/riot/regions"

// Riot's API (developer.riotgames.com/apis). Only what Baseline shows: the account behind a
// Riot ID, its server, its Solo/Duo rank and its most-played champions.

/** Riot couldn't answer right now (rate limited, down, a bad or expired key): try again later. */
export class RiotUnavailable extends Error {
  constructor(
    message: string,
    /** Seconds Riot asked us to wait, when it said. */
    readonly retryAfter: number | null = null
  ) {
    super(message)
  }
}

const TIMEOUT_MS = 6000

function urlFor(host: string, path: string) {
  // The E2E tests' fake Riot takes every host under one origin.
  return env.RIOT_API_URL ? `${env.RIOT_API_URL}/${host}${path}` : `https://${host}${path}`
}

/** A GET to Riot; null when there's no such thing (404). */
async function get<T>(host: string, path: string, { key = true } = {}): Promise<T | null> {
  let response: Response
  try {
    response = await fetch(urlFor(host, path), {
      headers: key && env.RIOT_API_KEY ? { "X-Riot-Token": env.RIOT_API_KEY } : {},
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    })
  } catch (error) {
    throw new RiotUnavailable(`Riot didn't answer: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (response.status === 404) return null
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after")) || null
    throw new RiotUnavailable(`Riot answered ${response.status} for ${host}${path.split("?")[0]}`, retryAfter)
  }
  return (await response.json()) as T
}

export type RiotAccount = { puuid: string; gameName: string; tagLine: string }

/** The account behind a Riot ID, with Riot's spelling of it; null if there's none. */
export function findAccount({ gameName, tagLine }: { gameName: string; tagLine: string }) {
  return get<RiotAccount>(
    "americas.api.riotgames.com",
    `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`
  )
}

/** The League server an account plays on, e.g. "na1" or "kr". */
export async function findPlatform(puuid: string) {
  const found = await get<{ region: string }>(
    "americas.api.riotgames.com",
    `/riot/account/v1/region/by-game/lol/by-puuid/${encodeURIComponent(puuid)}`
  )
  const platform = found?.region?.toLowerCase()
  return platform && isKnownPlatform(platform) ? platform : DEFAULT_PLATFORM
}

export type RiotLeagueEntry = {
  queueType: string
  tier: string
  rank: string
  leaguePoints: number
  wins: number
  losses: number
}

/** Their Solo/Duo standing this season, or null if they're unranked in it. */
export async function findSoloRank(platform: string, puuid: string) {
  const entries = await get<RiotLeagueEntry[]>(
    `${platform}.api.riotgames.com`,
    `/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`
  )
  return entries?.find((e) => e.queueType === "RANKED_SOLO_5x5") ?? null
}

export type RiotMastery = { championId: number; championLevel: number; championPoints: number }

/** Their champions with the most mastery, most first. */
export async function findTopMastery(platform: string, puuid: string, count: number) {
  return (
    (await get<RiotMastery[]>(
      `${platform}.api.riotgames.com`,
      `/lol/champion-mastery/v4/champion-masteries/by-puuid/${encodeURIComponent(puuid)}/top?count=${count}`
    )) ?? []
  )
}

type ChampionData = { version: string; byId: Map<number, { key: string; name: string }> }
let champions: { data: ChampionData; fetchedAt: number } | null = null
const CHAMPIONS_TTL_MS = 12 * 3_600_000

/** Champion names and icon keys from Data Dragon (Riot's public game data), cached for half a day. */
export async function championData(): Promise<ChampionData> {
  if (champions && Date.now() - champions.fetchedAt < CHAMPIONS_TTL_MS) return champions.data
  const host = "ddragon.leagueoflegends.com"
  const [version] = (await get<string[]>(host, "/api/versions.json", { key: false })) ?? []
  if (!version) throw new RiotUnavailable("Data Dragon has no versions")
  const list = await get<{ data: Record<string, { key: string; id: string; name: string }> }>(
    host,
    `/cdn/${version}/data/en_US/champion.json`,
    { key: false }
  )
  if (!list) throw new RiotUnavailable("Data Dragon has no champion list")
  const byId = new Map(Object.values(list.data).map((c) => [Number(c.key), { key: c.id, name: c.name }]))
  champions = { data: { version, byId }, fetchedAt: Date.now() }
  return champions.data
}
