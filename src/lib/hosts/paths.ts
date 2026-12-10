import type { Route } from "next"

// Links into the host workspace. Route typing can't check these dynamic URLs,
// so every link is built here.

/** A host's workspace pages. */
export type HostPage = "tournaments" | "tournaments/new" | "members" | "settings"

/** A tournament's workspace tabs (no section: the overview). */
export const TOURNAMENT_SECTIONS = ["registrations", "bracket", "prizes", "settings"] as const
export type TournamentSection = (typeof TOURNAMENT_SECTIONS)[number]

export function manageHostPath(handle: string, page?: HostPage): Route {
  return `/manage/${handle}${page ? `/${page}` : ""}` as Route
}

export function manageTournamentPath(handle: string, tournamentId: string, section?: TournamentSection): Route {
  return `/manage/${handle}/tournaments/${tournamentId}${section ? `/${section}` : ""}` as Route
}
