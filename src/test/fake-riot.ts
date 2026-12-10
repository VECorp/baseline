// A stand-in for Riot's API and Data Dragon, for tests (integration tests stub fetch with it,
// the E2E fake Riot server serves it). Requests look like Riot's, by host and path:
// - A Riot ID whose name starts with "Nobody" has no account.
// - "Ranked<Tier>" names are ranked in Solo/Duo, e.g. "RankedDiamond" is Diamond II, 42 LP, 30W 20L;
//   everyone else is unranked.
// - A "KR1" tag plays on the Korean server; everyone else on NA.
// - Everyone's top champions are Ahri, Zed and Lux.

export const FAKE_DDRAGON_VERSION = "15.1.1"

const CHAMPIONS = {
  Ahri: { key: "103", id: "Ahri", name: "Ahri" },
  Zed: { key: "238", id: "Zed", name: "Zed" },
  Lux: { key: "99", id: "Lux", name: "Lux" },
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
const notFound = () => json({ status: { message: "Data not found", status_code: 404 } }, 404)

/** The fake's answer to a request for https://{host}{path}. */
export function fakeRiot(host: string, pathAndQuery: string): Response {
  const path = decodeURIComponent(pathAndQuery.split("?")[0])
  if (host === "ddragon.leagueoflegends.com") {
    if (path === "/api/versions.json") return json([FAKE_DDRAGON_VERSION])
    if (path.endsWith("/data/en_US/champion.json")) return json({ data: CHAMPIONS })
    return notFound()
  }
  let match = path.match(/^\/riot\/account\/v1\/accounts\/by-riot-id\/([^/]+)\/([^/]+)$/)
  if (match) {
    const [, gameName, tagLine] = match
    if (gameName.startsWith("Nobody")) return notFound()
    return json({ puuid: `puuid:${gameName}#${tagLine}`, gameName, tagLine })
  }
  match = path.match(/^\/riot\/account\/v1\/region\/by-game\/lol\/by-puuid\/(.+)$/)
  if (match) return json({ puuid: match[1], game: "lol", region: match[1].endsWith("#KR1") ? "kr" : "na1" })
  match = path.match(/^\/lol\/league\/v4\/entries\/by-puuid\/puuid:([^#]+)#/)
  if (match) {
    const tier = match[1].startsWith("Ranked") ? match[1].slice("Ranked".length).toUpperCase() || "GOLD" : null
    return json(
      tier
        ? [{ queueType: "RANKED_SOLO_5x5", tier, rank: "II", leaguePoints: 42, wins: 30, losses: 20 }]
        : [{ queueType: "RANKED_FLEX_SR", tier: "BRONZE", rank: "IV", leaguePoints: 5, wins: 1, losses: 3 }]
    )
  }
  if (/^\/lol\/champion-mastery\/v4\/champion-masteries\/by-puuid\/[^/]+\/top$/.test(path)) {
    return json([
      { championId: 103, championLevel: 40, championPoints: 512_300 },
      { championId: 238, championLevel: 12, championPoints: 98_000 },
      { championId: 99, championLevel: 7, championPoints: 41_500 },
    ])
  }
  return notFound()
}

/** fetch() for the fake: takes Riot's own URLs. */
export async function fakeRiotFetch(input: string | URL | Request): Promise<Response> {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url)
  return fakeRiot(url.host, url.pathname + url.search)
}
