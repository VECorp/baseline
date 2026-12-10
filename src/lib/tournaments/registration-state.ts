// Whether a tournament is accepting registrations right now, and how full it is.

export type TournamentStatus = "draft" | "published" | "in_progress" | "completed" | "canceled"

export type Occupancy = {
  /** Teams (pre-made) holding a whole team spot. */
  teams: number
  /** Individual players: everyone in 1v1 formats, solo sign-ups in team formats. */
  players: number
}

export type RegistrationState =
  | { kind: "draft" }
  | { kind: "open"; seatsLeft: number; spotsLeft: number }
  | { kind: "full" }
  | { kind: "closed" }
  /** Brackets are published but play hasn't started yet. */
  | { kind: "posted" }
  | { kind: "live" }
  | { kind: "completed" }
  | { kind: "canceled" }

/** Seats are players. A team spot is teamSize seats; solo players take one seat each. */
export function seatCapacity(maxEntries: number, teamSize: number) {
  return maxEntries * teamSize
}

export function seatsTaken({ teams, players }: Occupancy, teamSize: number) {
  return teams * teamSize + players
}

export function registrationState(
  t: { status: TournamentStatus; startsAt: Date; registrationDeadline: Date; maxEntries: number; teamSize: number },
  occupancy: Occupancy,
  now: Date
): RegistrationState {
  if (t.status === "draft") return { kind: "draft" }
  if (t.status === "canceled") return { kind: "canceled" }
  if (t.status === "completed") return { kind: "completed" }
  if (t.status === "in_progress") return now < t.startsAt ? { kind: "posted" } : { kind: "live" }
  if (now >= t.registrationDeadline) return { kind: "closed" }
  const seatsLeft = seatCapacity(t.maxEntries, t.teamSize) - seatsTaken(occupancy, t.teamSize)
  if (seatsLeft <= 0) return { kind: "full" }
  return { kind: "open", seatsLeft, spotsLeft: Math.floor(seatsLeft / t.teamSize) }
}

/** Whether a new pre-made team (teamSize seats) or a single player still fits. */
export function canFit(kind: "team" | "player", t: { maxEntries: number; teamSize: number }, occupancy: Occupancy) {
  const left = seatCapacity(t.maxEntries, t.teamSize) - seatsTaken(occupancy, t.teamSize)
  return kind === "team" ? left >= t.teamSize : left >= 1
}

export const REGISTRATION_LABEL: Record<RegistrationState["kind"], string> = {
  draft: "Draft",
  open: "Registration open",
  full: "Full",
  closed: "Registration closed",
  posted: "Bracket posted",
  live: "Live now",
  completed: "Final",
  canceled: "Canceled",
}
