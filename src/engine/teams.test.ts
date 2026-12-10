import fc from "fast-check"
import { describe, expect, it } from "vitest"
import { applyRosterEdit, formTeams, type PremadeTeam, type SoloPlayer } from "./teams"

const solo = (userId: string, strength: number, minute = 0): SoloPlayer => ({
  userId,
  strength,
  registeredAt: `2026-10-01T10:${String(minute).padStart(2, "0")}:00Z`,
})

const premade = (
  entryId: string,
  members: Array<[string, number]>,
  overrides: Partial<PremadeTeam> = {}
): PremadeTeam => ({
  entryId,
  members: members.map(([userId, strength]) => ({ userId, strength })),
  acceptSoloFill: true,
  registeredAt: "2026-10-01T09:00:00Z",
  ...overrides,
})

describe("formTeams", () => {
  it("pairs the strongest with the weakest in doubles", () => {
    const result = formTeams({
      teamSize: 2,
      premade: [],
      solos: [solo("a", 1400), solo("b", 1300), solo("c", 1100), solo("d", 1000)],
    })
    const pairs = result.teams.map((t) => [...t.members].sort().join("+")).sort()
    expect(pairs).toEqual(["a+d", "b+c"])
    expect(result.spread).toBe(0)
    expect(result.teams.every((t) => t.entryId === null)).toBe(true)
  })

  it("leaves the latest-registered solo players over", () => {
    const result = formTeams({
      teamSize: 3,
      premade: [],
      solos: [
        solo("early", 1000, 1),
        solo("b", 1100, 2),
        solo("c", 1200, 3),
        solo("late1", 1300, 4),
        solo("late2", 900, 5),
      ],
    })
    expect(result.leftovers.sort()).toEqual(["late1", "late2"])
    expect(result.teams).toHaveLength(1)
  })

  it("fills partial pre-made teams first and never moves their members", () => {
    const result = formTeams({
      teamSize: 3,
      premade: [
        premade("t1", [
          ["cap", 1500],
          ["mate", 1400],
        ]),
      ],
      solos: [solo("s1", 1000, 1), solo("s2", 1200, 2), solo("s3", 1100, 3), solo("s4", 1300, 4)],
    })
    const t1 = result.teams.find((t) => t.entryId === "t1")!
    expect(t1.members.slice(0, 2)).toEqual(["cap", "mate"])
    expect(t1.added).toHaveLength(1)
    // The strong partial team gets the weakest solo player.
    expect(t1.added).toEqual(["s1"])
    expect(result.teams).toHaveLength(2)
    expect(result.leftovers).toEqual([])
  })

  it("leaves teams unfilled when there aren't enough solos or the captain opted out", () => {
    const result = formTeams({
      teamSize: 3,
      premade: [
        premade("short", [["x", 1000]]),
        premade(
          "closed",
          [
            ["y", 1000],
            ["z", 1000],
          ],
          { acceptSoloFill: false }
        ),
      ],
      solos: [solo("s1", 1000)],
    })
    expect(result.unfilled.sort()).toEqual(["closed", "short"])
    expect(result.leftovers).toEqual(["s1"])
    expect(result.mergeSuggestions).toEqual([["closed", "short"]])
  })

  it("keeps full pre-made teams as they are", () => {
    const result = formTeams({
      teamSize: 2,
      premade: [
        premade("full", [
          ["a", 1],
          ["b", 2],
        ]),
      ],
      solos: [],
    })
    expect(result.teams).toEqual([{ entryId: "full", members: ["a", "b"], added: [], total: 3, topMember: "b" }])
  })

  it("rejects duplicate players and oversized teams", () => {
    expect(() => formTeams({ teamSize: 2, premade: [premade("t", [["a", 1]])], solos: [solo("a", 1)] })).toThrow()
    expect(() =>
      formTeams({
        teamSize: 1,
        premade: [
          premade("t", [
            ["a", 1],
            ["b", 1],
          ]),
        ],
        solos: [],
      })
    ).toThrow()
  })

  it("forms exact-size teams, never moves pre-made members and places every solo once", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.array(fc.integer({ min: 600, max: 1600 }), { maxLength: 30 }),
        fc.array(fc.tuple(fc.integer({ min: 1, max: 5 }), fc.boolean()), { maxLength: 4 }),
        (teamSize, soloStrengths, teamShapes) => {
          let n = 0
          const teams = teamShapes.map(([size, accept], i) =>
            premade(
              `t${i}`,
              Array.from({ length: Math.min(size, teamSize) }, () => [`p${n++}`, 1000] as [string, number]),
              { acceptSoloFill: accept, registeredAt: `2026-10-01T09:0${i}:00Z` }
            )
          )
          const solos = soloStrengths.map((s, i) => solo(`s${i}`, s, i % 60))
          const result = formTeams({ teamSize, premade: teams, solos })

          for (const team of result.teams) expect(team.members).toHaveLength(teamSize)
          for (const team of teams) {
            const formed = result.teams.find((t) => t.entryId === team.entryId)
            if (formed) expect(formed.members.slice(0, team.members.length)).toEqual(team.members.map((m) => m.userId))
            else expect(result.unfilled).toContain(team.entryId)
          }
          const soloIds = solos.map((s) => s.userId)
          const used = [...result.teams.flatMap((t) => t.added), ...result.leftovers]
          expect(used.sort()).toEqual([...soloIds].sort())
          expect(result.leftovers.length).toBeLessThan(
            Math.max(teamSize, 1) + (result.unfilled.length > 0 ? solos.length : 0)
          )
        }
      ),
      { numRuns: 150 }
    )
  })

  it("balances better than a straight draft", () => {
    const strengths = [1600, 1550, 1500, 1200, 1150, 1100, 900, 850, 800]
    const result = formTeams({ teamSize: 3, premade: [], solos: strengths.map((s, i) => solo(`s${i}`, s, i)) })
    // A straight draft (top three together) would spread 4650 - 2550 = 2100.
    expect(result.spread).toBeLessThanOrEqual(100)
  })
})

describe("applyRosterEdit", () => {
  const rosters = [
    { entryId: "t1", members: ["a", "b"] },
    { entryId: "t2", members: ["c", "d"] },
  ]

  it("moves and swaps players", () => {
    const moved = applyRosterEdit(rosters, new Set(), { op: "movePlayer", user: "a", to: "t2" }, 2)
    expect(moved.ok && moved.value).toEqual([
      { entryId: "t1", members: ["b"] },
      { entryId: "t2", members: ["c", "d", "a"] },
    ])
    expect(moved.ok && moved.warnings.map((w) => w.code)).toEqual(["TEAM_SIZE_MISMATCH"])
    const swapped = applyRosterEdit(rosters, new Set(), { op: "swapPlayers", a: "a", b: "c" }, 2)
    expect(swapped.ok && swapped.value).toEqual([
      { entryId: "t1", members: ["c", "b"] },
      { entryId: "t2", members: ["a", "d"] },
    ])
    expect(swapped.ok && swapped.warnings).toEqual([])
  })

  it("keeps the rosters of teams that already played", () => {
    expect(applyRosterEdit(rosters, new Set(["t2"]), { op: "swapPlayers", a: "a", b: "c" })).toMatchObject({
      ok: false,
      error: { code: "TEAM_HAS_PLAYED" },
    })
  })

  it("won't empty a team", () => {
    const solo1 = [
      { entryId: "t1", members: ["a"] },
      { entryId: "t2", members: ["c"] },
    ]
    expect(applyRosterEdit(solo1, new Set(), { op: "movePlayer", user: "a", to: "t2" })).toMatchObject({
      ok: false,
      error: { code: "TEAM_EMPTY" },
    })
  })
})
