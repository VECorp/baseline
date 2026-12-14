// Serializable bracket view model shared by the public bracket, the admin
// editor and result entry. Built on the server from the stored bracket.
import type { Score } from "@/engine"
import type { Scoreboard } from "@/lib/live/scoreboard"

export type BracketEntryView = {
  id: string
  name: string
  seed: number | null
  kind: "player" | "team"
  status: "active" | "withdrawn" | "disqualified"
  /** Players in the entry (one for 1v1), for avatars and links. */
  members: { userId: string; fullName: string; handle: string | null; photoUrl: string | null }[]
  /** Admin-only: the strength used for seeding. */
  strength?: number | null
}

export type MatchSideView = {
  /** undefined = not decided yet (waiting on an earlier match); null = empty (bye). */
  entryId: string | null | undefined
  /** e.g. "Winner of QF 1" while undecided. */
  placeholder: string | null
  /** First-round slot this side is drawn from (for the admin editor), or null. */
  slot: number | null
}

export type MatchView = {
  id: string
  key: string
  bracket: "W" | "L" | "GF" | "P3" | "RR"
  round: number
  position: number
  /** Short label like "QF 2", "SF 1", "Final", "3rd place". */
  label: string
  status: "pending" | "ready" | "completed" | "bye" | "void"
  sides: [MatchSideView, MatchSideView]
  winnerEntryId: string | null
  resultType: "played" | "walkover" | "forfeit" | "dq" | null
  /** The raw score oriented to sides[0] / sides[1] (for editing). */
  score: Score | null
  /** Games won oriented to sides[0] / sides[1], ready to display, e.g. ["2", "1"]. */
  scoreText: [string, string] | null
  /** How it ended when it wasn't played out: "Walkover", "Forfeit" or "DQ". */
  resultNote: string | null
  scheduledAt: string | null
  /** Which court it's played on, e.g. "Court 1" (stored as the match's court). */
  court: string | null
  /** The point-by-point score, while it's being played live and after (set scores and who serves). */
  live: (Scoreboard & { finished: boolean }) | null
  /** Who keeps the live score; without one, the players can. */
  umpire: { id: string; name: string } | null
}

export type RoundView = { round: number; label: string; matches: MatchView[] }

export type DivisionView = {
  id: string
  name: string
  status: "draft" | "published" | "in_progress" | "completed"
  revision: number
  size: number
  rounds: RoundView[]
  thirdPlace: MatchView | null
  entries: Record<string, BracketEntryView>
  /** Final standings once complete. */
  /** Places so far (final once the bracket is complete), with any prize money won. */
  placements: { entryId: string; placeFrom: number; placeTo: number; prizeCents: number }[]
}
