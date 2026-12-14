// Tennis' formats, court surfaces and ratings: how the game starts out,
// how tournaments pick a surface, and how admins edit them under Admin > Game.
import { and, asc, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"

import { resolve, type Score } from "@/engine"
import { db } from "@/lib/db"
import {
  entryMembers,
  placements,
  playerGames,
  skillLevels,
  gameFormats,
  gameModeFormats,
  gameModes,
  games,
  tournaments,
} from "@/lib/db/schema"
import { gameInputSchema, type GameFormInput } from "@/lib/game/game-input"
import { utcToLocalInput } from "@/lib/time"
import { tournamentInputSchema, type TournamentInput } from "@/lib/tournaments/input"
import { getGame, getGameFormValues } from "@/server/queries/game"
import { getGameStats, getMatchHistory } from "@/server/queries/player-history"
import {
  getTournamentFormValues,
  listPublicTournaments,
  PUBLIC_TOURNAMENTS_PAGE_SIZE,
} from "@/server/queries/tournaments"
import {
  createPlayer,
  createTournamentFor,
  divisionsOf,
  playDivision,
  registerPaid,
  seedGame,
  type TestGame,
} from "@/test/fixtures"
import { managedByAdmin } from "@/test/authz"
import { resetDatabase } from "@/test/db"
import { actAsAdmin } from "@/test/session"
import { publishDivision } from "./bracket-admin"
import { loadBracketState } from "./bracket-store"
import { generateBrackets } from "./brackets"
import { saveGame } from "./game"
import { saveMatchResult } from "./results"
import { createTournament, updateTournament } from "./tournaments"

const TZ = "America/New_York"
const DAY = 24 * 60 * 60 * 1000

async function idsOf(game: TestGame) {
  const [formats, modes] = await Promise.all([
    db.select().from(gameFormats).where(eq(gameFormats.gameId, game.id)),
    db.select().from(gameModes).where(eq(gameModes.gameId, game.id)),
  ])
  return {
    format: (name: string) => formats.find((f) => f.name === name)!.id,
    mode: (name: string) => modes.find((m) => m.name === name)!.id,
  }
}

function tournamentInput(formatId: string, modeId: string | null): TournamentInput {
  const now = Date.now()
  return {
    name: "Court Night",
    formatId,
    modeId,
    description: null,
    startsAt: utcToLocalInput(new Date(now + 7 * DAY), TZ),
    registrationDeadline: utcToLocalInput(new Date(now + 6 * DAY), TZ),
    venueDetails: "Central Park courts 1 and 2. Check in 15 minutes before.",
    streamUrl: null,
    maxEntries: 8,
    entryFee: 10,
    payoutKind: "fixed",
    prizeCapMultiple: null,
    prizeNote: null,
    payoutPlaces: [{ value: 100 }],
    thirdPlaceMatch: false,
    drawMode: "strict",
    tier: "open",
    scoring: "bo3_mtb",
  }
}

const create = (input: TournamentInput) => db.transaction((tx) => createTournament(tx, input, null, TZ))

/** Which formats each mode is played in, by name. */
async function modeMap(gameId: string) {
  const rows = await db
    .select({ mode: gameModes.name, format: gameFormats.name, active: gameModes.active })
    .from(gameModes)
    .leftJoin(gameModeFormats, eq(gameModeFormats.modeId, gameModes.id))
    .leftJoin(gameFormats, eq(gameFormats.id, gameModeFormats.formatId))
    .where(eq(gameModes.gameId, gameId))
    .orderBy(asc(gameModes.sortOrder), asc(gameFormats.sortOrder))
  const map: Record<string, { active: boolean; formats: string[] }> = {}
  for (const row of rows) {
    map[row.mode] ??= { active: row.active, formats: [] }
    if (row.format) map[row.mode].formats.push(row.format)
  }
  return map
}

/** Saves the game the way the admin form does: from its current values, edited. */
async function resave(edit: (values: GameFormInput) => GameFormInput) {
  const { id, ...values } = await getGameFormValues()
  const input = gameInputSchema.parse(edit(values))
  await db.transaction((tx) => saveGame(tx, id, input))
}

describe("the game", () => {
  beforeEach(async () => {
    await resetDatabase()
    // The admin form queries are admin-only.
    actAsAdmin()
  })

  it("starts with Singles and Doubles, Hard, Clay and Grass in both, the NTRP ratings and the hands", async () => {
    const seeded = await seedGame()
    const game = await getGame()
    const formatName = (id: string) => game.formats.find((f) => f.id === id)!.name

    expect(game).toMatchObject({ id: seeded.id, slug: "tennis", name: "Tennis", minAge: 13 })
    expect(game.formats.map((f) => [f.name, f.slug, f.teamSize])).toEqual([
      ["Singles", "singles", 1],
      ["Doubles", "doubles", 2],
    ])
    expect(game.modes.map((m) => [m.name, m.slug, m.formatIds.map(formatName)])).toEqual([
      ["Hard", "hard", ["Singles", "Doubles"]],
      ["Clay", "clay", ["Singles", "Doubles"]],
      ["Grass", "grass", ["Singles", "Doubles"]],
    ])
    expect(game.skillLevels.map((l) => [l.label, l.rank])).toEqual([
      ["2.5", 0],
      ["3.0", 1],
      ["3.5", 2],
      ["4.0", 3],
      ["4.5", 4],
      ["5.0+", 5],
    ])
    expect(game.positions).toEqual(["Right-handed", "Left-handed"])
    expect(await db.select().from(games)).toHaveLength(1)
  })

  it("gives the admin form what it saves, so saving it unchanged changes nothing", async () => {
    const { id } = await seedGame()
    const { id: formId, ...before } = await getGameFormValues()
    expect(formId).toBe(id)
    expect(before.matchmaking).toEqual({ weights: { skill: 5, experience: 2 } })
    await resave((values) => values)
    const { id: _id, ...after } = await getGameFormValues()
    expect(after).toEqual(before)
  })

  it("saves the minimum age, hands and matchmaking weights", async () => {
    const { id } = await seedGame()
    await resave((values) => ({
      ...values,
      minAge: 16,
      positions: ["Right-handed", "Left-handed", "Ambidextrous"],
      matchmaking: { weights: { skill: 3, experience: 0 } },
    }))
    const [row] = await db.select().from(games).where(eq(games.id, id))
    expect(row).toMatchObject({
      minAge: 16,
      positions: ["Right-handed", "Left-handed", "Ambidextrous"],
      matchmaking: { weights: { skill: 3, experience: 0 } },
    })
  })

  it("makes a tournament pick a court surface its format is played on, and freezes the surface's name", async () => {
    const game = await seedGame()
    // Grass is only played in Doubles here.
    await resave((values) => ({
      ...values,
      modes: values.modes.map((m) =>
        m.name === "Grass" ? { ...m, formatKeys: m.formatKeys.filter((key) => key !== values.formats[0].key) } : m
      ),
    }))
    const { format, mode } = await idsOf(game)

    await expect(create(tournamentInput(format("Doubles"), null))).rejects.toThrow("Pick a court surface.")
    await expect(create(tournamentInput(format("Singles"), mode("Grass")))).rejects.toThrow(
      "That court surface isn't played in Singles."
    )

    const created = await create(tournamentInput(format("Doubles"), mode("Grass")))
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, created.id))
    expect(t).toMatchObject({ gameId: game.id, modeId: mode("Grass") })
    expect(t.rules).toMatchObject({ formatName: "Doubles", modeName: "Grass", teamSize: 2 })

    // Renaming the surface later doesn't rewrite a tournament that's already out there.
    await resave((values) => ({
      ...values,
      modes: values.modes.map((m) => (m.name === "Grass" ? { ...m, name: "Lawn" } : m)),
    }))
    const [after] = await db.select().from(tournaments).where(eq(tournaments.id, created.id))
    expect(after.rules.modeName).toBe("Grass")
  })

  it("filters public tournaments by format and surface, and counts each format's", async () => {
    const game = await seedGame()
    const { format, mode } = await idsOf(game)
    const grassDoubles = await createTournamentFor(game, { format: "Doubles", mode: "Grass" })
    const hardDoubles = await createTournamentFor(game, { format: "Doubles", mode: "Hard" })
    const hardSingles = await createTournamentFor(game, { format: "Singles", mode: "Hard" })
    const list = async (filters: { formatId?: string; modeId?: string }) =>
      (await listPublicTournaments({ view: "upcoming", ...filters })).tournaments.map((t) => t.id).sort()

    expect(await list({})).toEqual([grassDoubles.id, hardDoubles.id, hardSingles.id].sort())
    expect(await list({ formatId: format("Doubles") })).toEqual([grassDoubles.id, hardDoubles.id].sort())
    expect(await list({ modeId: mode("Hard") })).toEqual([hardDoubles.id, hardSingles.id].sort())
    expect(await list({ formatId: format("Doubles"), modeId: mode("Grass") })).toEqual([grassDoubles.id])
    const { formats, upcoming } = await getGame()
    expect(formats.map((f) => [f.name, f.upcoming])).toEqual([
      ["Singles", 1],
      ["Doubles", 2],
    ])
    expect(upcoming).toBe(3)
  })

  it("pages public tournaments, every one on exactly one page even when they start together", async () => {
    const game = await seedGame()
    const startsAt = new Date(Date.now() + 7 * 24 * 3600_000)
    const made: string[] = []
    for (let i = 0; i < PUBLIC_TOURNAMENTS_PAGE_SIZE + 3; i++) {
      made.push((await createTournamentFor(game, { format: "Singles", startsAt })).id)
    }
    const first = await listPublicTournaments({ view: "upcoming" })
    const second = await listPublicTournaments({ view: "upcoming", page: 2 })
    expect([first.total, first.tournaments.length, second.tournaments.length]).toEqual([
      PUBLIC_TOURNAMENTS_PAGE_SIZE + 3,
      PUBLIC_TOURNAMENTS_PAGE_SIZE,
      3,
    ])
    expect([...first.tournaments, ...second.tournaments].map((t) => t.id).sort()).toEqual(made.sort())
    expect((await listPublicTournaments({ view: "upcoming", page: 3 })).tournaments).toEqual([])
  })

  it("locks the court surface once players have registered", async () => {
    const game = await seedGame()
    const { mode } = await idsOf(game)
    const t = await createTournamentFor(game, { format: "Doubles", mode: "Clay" })
    await registerPaid(t, await createPlayer(game))

    const form = (await getTournamentFormValues(await managedByAdmin(t.id), TZ))!
    const input = tournamentInputSchema.parse({ ...form.values, modeId: mode("Hard") })
    await expect(db.transaction((tx) => updateTournament(tx, t.id, input, TZ, new Date()))).rejects.toThrow(
      "Players have registered, so the format and court surface can't change."
    )
    // Everything else can still be edited.
    const unchanged = tournamentInputSchema.parse({ ...form.values, venueDetails: "Moved to courts 5 and 6" })
    await db.transaction((tx) => updateTournament(tx, t.id, unchanged, TZ, new Date()))
    const [after] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    expect(after).toMatchObject({ venueDetails: "Moved to courts 5 and 6", modeId: mode("Clay") })
  })

  it("edits surfaces: remaps formats, adds a surface for a brand-new format, retires a used surface", async () => {
    const game = await seedGame()
    const { mode } = await idsOf(game)
    await createTournamentFor(game, { format: "Doubles", mode: "Clay" })

    await resave((values) => ({
      ...values,
      // A new format, and a new surface that refers to it before either is saved.
      formats: [
        ...values.formats,
        { key: "new-triples", name: "Triples", teamSize: 3, allowSolo: true, allowTeams: true, active: true },
      ],
      modes: [
        // Clay is used by a tournament, so removing it only retires it.
        ...values.modes
          .filter((m) => m.name !== "Clay")
          .map((m) => ({ ...m, formatKeys: m.formatKeys.filter((key) => key !== values.formats[0].key) })),
        {
          name: "Carpet",
          description: "Indoor carpet",
          active: true,
          formatKeys: ["new-triples", values.formats[1].key],
        },
      ],
    }))

    expect(await modeMap(game.id)).toEqual({
      Hard: { active: true, formats: ["Doubles"] },
      Grass: { active: true, formats: ["Doubles"] },
      Clay: { active: false, formats: ["Singles", "Doubles"] },
      Carpet: { active: true, formats: ["Doubles", "Triples"] },
    })
    // Players only see active surfaces.
    expect((await getGame()).modes.map((m) => m.name)).toEqual(["Hard", "Grass", "Carpet"])

    // A retired surface can't host new tournaments.
    const { format } = await idsOf(game)
    await expect(create(tournamentInput(format("Doubles"), mode("Clay")))).rejects.toThrow(
      "Clay is no longer offered. Pick another court surface."
    )

    // An unused surface is deleted outright, and a deleted format leaves no mapping behind.
    await resave((values) => ({
      ...values,
      formats: values.formats.filter((f) => f.name !== "Triples"),
      modes: values.modes
        .filter((m) => m.name !== "Carpet")
        .map((m) => ({ ...m, formatKeys: m.formatKeys.filter((key) => key !== format("Triples")) })),
    }))
    expect(await modeMap(game.id)).toEqual({
      Hard: { active: true, formats: ["Doubles"] },
      Grass: { active: true, formats: ["Doubles"] },
      Clay: { active: false, formats: ["Singles", "Doubles"] },
    })
    const triples = await db
      .select()
      .from(gameFormats)
      .where(and(eq(gameFormats.gameId, game.id), eq(gameFormats.name, "Triples")))
    expect(triples).toHaveLength(0)
  })

  it("retires a format tournaments use instead of deleting it", async () => {
    const game = await seedGame()
    const { format } = await idsOf(game)
    await createTournamentFor(game, { format: "Doubles" })

    await resave((values) => ({
      ...values,
      formats: values.formats.filter((f) => f.name !== "Doubles"),
      modes: values.modes.map((m) => ({
        ...m,
        formatKeys: m.formatKeys.filter((key) => key !== format("Doubles")),
      })),
    }))
    const rows = await db.select().from(gameFormats).where(eq(gameFormats.gameId, game.id))
    expect(rows.map((f) => [f.name, f.active]).sort()).toEqual([
      ["Doubles", false],
      ["Singles", true],
    ])
    expect((await getGame()).formats.map((f) => f.name)).toEqual(["Singles"])
    await expect(create(tournamentInput(format("Doubles"), null))).rejects.toThrow(
      "Doubles is no longer offered. Pick another format."
    )
  })

  it("renames and reorders ratings, but won't drop one players hold", async () => {
    const game = await seedGame()
    const mid = game.levels.find((l) => l.label === "3.5")!
    await createPlayer(game, { skill: mid.rank })

    await expect(
      resave((values) => ({ ...values, skillLevels: values.skillLevels.filter((l) => l.label !== "3.5") }))
    ).rejects.toThrow('1 player has the rating "3.5". Rename it instead, or move them to another rating first.')

    await resave((values) => ({
      ...values,
      skillLevels: [
        ...values.skillLevels.filter((l) => l.label !== "5.0+"),
        { label: "5.0" },
        { label: "5.5" },
        { label: "6.0+" },
      ].map((l) => (l.label === "3.5" ? { ...l, label: "3.5 (solid)" } : l)),
    }))
    const levels = await db
      .select({ id: skillLevels.id, label: skillLevels.label, rank: skillLevels.rank })
      .from(skillLevels)
      .where(eq(skillLevels.gameId, game.id))
      .orderBy(asc(skillLevels.rank))
    expect(levels.map((l) => l.label)).toEqual(["2.5", "3.0", "3.5 (solid)", "4.0", "4.5", "5.0", "5.5", "6.0+"])
    // The player keeps their rating through the rename.
    const [held] = await db.select({ id: playerGames.skillLevelId }).from(playerGames)
    expect(held.id).toBe(mid.id)
    expect(levels[2].id).toBe(mid.id)
  })

  it("scores best-of-three-set matches, counting sets won in player stats", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", mode: "Hard", maxEntries: 2 })
    const [first, second] = [await createPlayer(game, { skill: 5 }), await createPlayer(game, { skill: 2 })]
    for (const player of [first, second]) await registerPaid(t, player)
    await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
    const [division] = await divisionsOf(t.id)
    await publishDivision(t.id, division.id, null, new Date())

    // A match needs its sets, and the winner has to have won more of them.
    const { division: current, state } = await loadBracketState(db, division.id)
    const [final] = resolve(state).matches
    const sides = final.sides as [string, string]
    const attempt = (score: Score | undefined) =>
      saveMatchResult({
        tournamentId: t.id,
        divisionId: division.id,
        matchKey: final.key,
        input: { winner: sides[0], type: "played", score },
        expectedRevision: current.revision,
        confirmInvalidate: [],
        actorId: null,
        now: new Date(),
      })
    await expect(attempt(undefined)).rejects.toThrow("Enter the sets won")
    await expect(attempt({ mode: "series", a: 1, b: 2 })).rejects.toThrow("The winner must win more sets")

    await playDivision(division.id, {
      score: (winner) => ({ mode: "series", a: winner === 0 ? 2 : 1, b: winner === 0 ? 1 : 2 }),
    })
    const [champion] = await db
      .select({ userId: entryMembers.userId })
      .from(placements)
      .innerJoin(entryMembers, eq(entryMembers.entryId, placements.entryId))
      .where(and(eq(placements.tournamentId, t.id), eq(placements.placeFrom, 1)))
    expect(await getGameStats(champion.userId)).toMatchObject({ wins: 1, losses: 0, gamesWon: 2, gamesLost: 1 })
    const { rows } = await getMatchHistory(champion.userId)
    expect(rows[0]).toMatchObject({ won: true, score: "2-1" })
  })

  it("lets two surfaces swap names in one save", async () => {
    const game = await seedGame()
    await resave((values) => ({
      ...values,
      modes: values.modes.map((m) => ({
        ...m,
        name: m.name === "Hard" ? "Clay" : m.name === "Clay" ? "Hard" : m.name,
      })),
    }))
    expect(Object.keys(await modeMap(game.id))).toEqual(["Clay", "Hard", "Grass"])
  })
})
