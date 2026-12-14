import type { Scoreboard } from "./scoreboard"

export type LiveSideView = {
  entryId: string
  name: string
  seed: number | null
  members: { userId: string; fullName: string; handle: string; photoUrl: string | null }[]
}

/** A match as the scoring screen and the live scoreboards show it. */
export type LiveMatchView = {
  id: string
  tournament: { id: string; name: string; slug: string }
  /** "QF 2", "Final"... */
  label: string
  status: "pending" | "ready" | "completed" | "bye" | "void"
  court: string | null
  scheduledAt: string | null
  sides: [LiveSideView | null, LiveSideView | null]
  formatLabel: string
  umpire: string | null
  umpireId: string | null
  /** Null until someone starts scoring it. */
  scoreboard: Scoreboard | null
  started: boolean
  finished: boolean
  updatedAt: string | null
}
