import { readdirSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { hostHandleSchema, RESERVED_HOST_HANDLES, suggestHostHandle } from "./input"
import { manageHostPath, manageTournamentPath } from "./paths"

describe("host handles", () => {
  it("are lowercase words joined by single hyphens", () => {
    expect(hostHandleSchema.parse("  Court-Rivals ")).toBe("court-rivals")
    expect(hostHandleSchema.parse("club42")).toBe("club42")
    for (const bad of ["ab", "a".repeat(31), "-rift", "rift-", "two--hyphens", "under_score", "spa ce", "émile"]) {
      expect(hostHandleSchema.safeParse(bad).success, bad).toBe(false)
    }
  })

  it("can't take a page the workspace already uses", () => {
    // Static folders under src/app/manage (inside route groups too) sit beside /manage/{handle}.
    const taken: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        if (/^\(.+\)$/.test(entry.name)) walk(path.join(dir, entry.name))
        else if (!entry.name.startsWith("[")) taken.push(entry.name)
      }
    }
    walk(path.resolve("src/app/manage"))
    expect(taken.length).toBeGreaterThan(0)
    for (const name of taken) expect(RESERVED_HOST_HANDLES, name).toContain(name)
    for (const name of RESERVED_HOST_HANDLES) expect(hostHandleSchema.safeParse(name).success, name).toBe(false)
  })

  it("are suggested from the host's name", () => {
    expect(suggestHostHandle("Court Rivals!")).toBe("court-rivals")
    expect(suggestHostHandle("Rock & Roll Ping Pong Club of the Greater Atlanta Area")).toBe(
      "rock-and-roll-ping-pong-club-o"
    )
    expect(
      hostHandleSchema.safeParse(suggestHostHandle("Rock & Roll Ping Pong Club of the Greater Atlanta Area")).success
    ).toBe(true)
  })
})

describe("workspace links", () => {
  it("point into the host's workspace", () => {
    expect(manageHostPath("court-rivals")).toBe("/manage/court-rivals")
    expect(manageHostPath("court-rivals", "tournaments/new")).toBe("/manage/court-rivals/tournaments/new")
    expect(manageTournamentPath("court-rivals", "t1")).toBe("/manage/court-rivals/tournaments/t1")
    expect(manageTournamentPath("court-rivals", "t1", "prizes")).toBe("/manage/court-rivals/tournaments/t1/prizes")
  })
})
