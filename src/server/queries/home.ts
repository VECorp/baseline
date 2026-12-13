import "server-only"

import { and, count, eq, inArray, ne, sql } from "drizzle-orm"
import { io } from "next/cache"
import { cache } from "react"

import { db } from "@/lib/db"
import { payouts, playerProfiles, tournaments } from "@/lib/db/schema"
import { getGame } from "./game"
import {
  listFeaturedTournaments,
  listUpcomingTournaments,
  UPCOMING_STATUSES,
  type TournamentSummary,
} from "./tournaments"
import { isPublicPlayer } from "./public-players"

export type HomeTournaments = {
  /** What admins featured, or the next few coming up when nothing is; the home list leads with these. */
  spotlight: TournamentSummary[]
  /** Whether admins picked the spotlight (or it's just what's next). */
  featured: boolean
  /** The rest of what's live or coming up, without the spotlight's. */
  upcoming: TournamentSummary[]
}

const SPOTLIGHT = 5
const FALLBACK_SPOTLIGHT = 3
const UPCOMING = 4

/** The home page's tournaments: the featured (or soonest) first, then the rest of the calendar. */
export const getHomeTournaments = cache(async (): Promise<HomeTournaments> => {
  const [featured, soonest] = await Promise.all([
    listFeaturedTournaments(SPOTLIGHT),
    listUpcomingTournaments(SPOTLIGHT + UPCOMING),
  ])
  const spotlight = featured.length ? featured : soonest.slice(0, FALLBACK_SPOTLIGHT)
  const shown = new Set(spotlight.map((t) => t.id))
  return {
    spotlight,
    featured: featured.length > 0,
    upcoming: soonest.filter((t) => !shown.has(t.id)).slice(0, UPCOMING),
  }
})

export type CommunityStats = {
  /** Players with a finished profile. */
  players: number
  /** Tournaments open for sign-ups or being played right now. */
  upcoming: number
  /** Tournaments played to the end. */
  played: number
  /** Prize money won so far (paid or still owed). */
  prizeCents: number
}

/** The community at a glance, for the home page. */
export async function getCommunityStats(): Promise<CommunityStats> {
  await io()
  const [[players], [upcoming], [played], [prizes]] = await Promise.all([
    db.select({ n: count() }).from(playerProfiles).where(isPublicPlayer()),
    db.select({ n: count() }).from(tournaments).where(inArray(tournaments.status, UPCOMING_STATUSES)),
    db.select({ n: count() }).from(tournaments).where(eq(tournaments.status, "completed")),
    db
      .select({ cents: sql<number>`coalesce(sum(${payouts.amountCents}), 0)`.mapWith(Number) })
      .from(payouts)
      .innerJoin(tournaments, eq(tournaments.id, payouts.tournamentId))
      .where(and(ne(payouts.status, "void"), inArray(tournaments.status, ["in_progress", "completed"]))),
  ])
  return { players: players.n, upcoming: upcoming.n, played: played.n, prizeCents: prizes.cents }
}

export type HomeMode = {
  slug: string
  name: string
  description: string | null
  /** Open or live tournaments in this mode. */
  upcoming: number
  /** The formats it's played in, as /tournaments filters. */
  formats: { slug: string; name: string }[]
}

/** The court surfaces on offer, with what's coming up in each, for the home page. */
export async function getHomeModes(): Promise<HomeMode[]> {
  const [game, counts] = await Promise.all([
    getGame(),
    db
      .select({ modeId: tournaments.modeId, n: count() })
      .from(tournaments)
      .where(inArray(tournaments.status, UPCOMING_STATUSES))
      .groupBy(tournaments.modeId),
  ])
  return game.modes.map((mode) => ({
    slug: mode.slug,
    name: mode.name,
    description: mode.description,
    upcoming: counts.find((c) => c.modeId === mode.id)?.n ?? 0,
    formats: game.formats.filter((f) => mode.formatIds.includes(f.id)).map((f) => ({ slug: f.slug, name: f.name })),
  }))
}
