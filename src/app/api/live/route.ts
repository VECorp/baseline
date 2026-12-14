import { connection } from "next/server"
import { z } from "zod"

import { getAllLiveMatches, getLiveMatch, getTournamentLiveMatches } from "@/server/queries/live-scores"

/**
 * Live scores for the scoreboards to poll: ?tournament=<id> (its live matches),
 * ?match=<id> (one match), or nothing (every live match). Public.
 */
export async function GET(request: Request) {
  await connection()
  const params = new URL(request.url).searchParams
  const uuid = z.uuid()
  const tournament = params.get("tournament")
  const match = params.get("match")
  const headers = { "cache-control": "no-store" }
  if (match) {
    if (!uuid.safeParse(match).success) return Response.json({ error: "Not found" }, { status: 404, headers })
    const view = await getLiveMatch(match)
    return view ? Response.json(view, { headers }) : Response.json({ error: "Not found" }, { status: 404, headers })
  }
  if (tournament) {
    if (!uuid.safeParse(tournament).success) return Response.json([], { headers })
    return Response.json(await getTournamentLiveMatches(tournament), { headers })
  }
  return Response.json(await getAllLiveMatches(), { headers })
}
