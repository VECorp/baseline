import { describe, expect, it } from "vitest"

import { canFit, registrationState } from "./registration-state"

const now = new Date("2026-06-10T12:00:00Z")
const base = {
  status: "published" as const,
  startsAt: new Date("2026-06-14T18:00:00Z"),
  registrationDeadline: new Date("2026-06-12T23:00:00Z"),
  maxEntries: 8,
  teamSize: 1,
}
const empty = { teams: 0, players: 0 }

describe("registrationState", () => {
  it("is open with spots left before the deadline", () => {
    expect(registrationState(base, { teams: 0, players: 5 }, now)).toEqual({ kind: "open", seatsLeft: 3, spotsLeft: 3 })
  })

  it("is full when every seat is taken, and closed after the deadline", () => {
    expect(registrationState(base, { teams: 0, players: 8 }, now)).toEqual({ kind: "full" })
    expect(registrationState(base, empty, new Date("2026-06-13T00:00:00Z"))).toEqual({ kind: "closed" })
  })

  it("counts team spots in seats: a pre-made team takes a whole spot", () => {
    const teams = { ...base, maxEntries: 4, teamSize: 3 }
    expect(registrationState(teams, { teams: 3, players: 2 }, now)).toEqual({
      kind: "open",
      seatsLeft: 1,
      spotsLeft: 0,
    })
    expect(canFit("team", teams, { teams: 3, players: 2 })).toBe(false)
    expect(canFit("player", teams, { teams: 3, players: 2 })).toBe(true)
  })

  it("shows posted brackets as live only once play starts", () => {
    const running = { ...base, status: "in_progress" as const }
    expect(registrationState(running, empty, now)).toEqual({ kind: "posted" })
    expect(registrationState(running, empty, new Date("2026-06-14T18:00:00Z"))).toEqual({ kind: "live" })
  })

  it("passes through the terminal states", () => {
    expect(registrationState({ ...base, status: "draft" }, empty, now)).toEqual({ kind: "draft" })
    expect(registrationState({ ...base, status: "completed" }, empty, now)).toEqual({ kind: "completed" })
    expect(registrationState({ ...base, status: "canceled" }, empty, now)).toEqual({ kind: "canceled" })
  })
})
