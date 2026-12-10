// League of Legends' formats, game modes and ranks: how the game starts out,
// how tournaments pick a mode, and how admins edit them under Admin > Game.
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
    name: "Rift Night",
    formatId,
    modeId,
    description: null,
    startsAt: utcToLocalInput(new Date(now + 7 * DAY), TZ),
    registrationDeadline: utcToLocalInput(new Date(now + 6 * DAY), TZ),
    onlineDetails: "Discord: discord.gg/baseline, lobby Rift Night",
    streamUrl: null,
    maxEntries: 8,
    entryFee: 10,
    payoutKind: "fixed",
    prizeCapMultiple: null,
    prizeNote: null,
    payoutPlaces: [{ value: 100 }],
    thirdPlaceMatch: false,
    drawMode: "strict",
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

  it("starts with ARAM in every format, Summoner's Rift 5v5 only, the ranked tiers and the roles", async () => {
    const seeded = await seedGame()
    const game = await getGame()
    const formatName = (id: string) => game.formats.find((f) => f.id === id)!.name

    expect(game).toMatchObject({ id: seeded.id, slug: "league-of-legends", name: "League of Legends", minAge: 13 })
    expect(game.formats.map((f) => [f.name, f.slug, f.teamSize])).toEqual([
      ["1v1", "1v1", 1],
      ["2v2", "2v2", 2],
      ["3v3", "3v3", 3],
      ["5v5", "5v5", 5],
    ])
    expect(game.modes.map((m) => [m.name, m.slug, m.formatIds.map(formatName)])).toEqual([
      ["ARAM", "aram", ["1v1", "2v2", "3v3", "5v5"]],
      ["Summoner's Rift", "summoners-rift", ["5v5"]],
    ])
    expect(game.skillLevels.map((l) => [l.label, l.rank])).toEqual([
      ["Iron", 0],
      ["Bronze", 1],
      ["Silver", 2],
      ["Gold", 3],
      ["Platinum", 4],
      ["Emerald", 5],
      ["Diamond", 6],
      ["Master+", 7],
    ])
    expect(game.positions).toEqual(["Top", "Jungle", "Mid", "ADC", "Support", "Fill"])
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

  it("saves the minimum age, roles and matchmaking weights", async () => {
    const { id } = await seedGame()
    await resave((values) => ({
      ...values,
      minAge: 16,
      positions: ["Top", "Jungle", "Mid", "Bot", "Support"],
      matchmaking: { weights: { skill: 3, experience: 0 } },
    }))
    const [row] = await db.select().from(games).where(eq(games.id, id))
    expect(row).toMatchObject({
      minAge: 16,
      positions: ["Top", "Jungle", "Mid", "Bot", "Support"],
      matchmaking: { weights: { skill: 3, experience: 0 } },
    })
  })

  it("makes a tournament pick a mode its format is played in, and freezes the mode's name", async () => {
    const game = await seedGame()
    const { format, mode } = await idsOf(game)

    await expect(create(tournamentInput(format("5v5"), null))).rejects.toThrow("Pick a game mode.")
    await expect(create(tournamentInput(format("1v1"), mode("Summoner's Rift")))).rejects.toThrow(
      "That game mode isn't played in 1v1."
    )

    const created = await create(tournamentInput(format("5v5"), mode("Summoner's Rift")))
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, created.id))
    expect(t).toMatchObject({ gameId: game.id, modeId: mode("Summoner's Rift") })
    expect(t.rules).toMatchObject({ formatName: "5v5", modeName: "Summoner's Rift", teamSize: 5 })

    // Renaming the mode later doesn't rewrite a tournament that's already out there.
    await resave((values) => ({
      ...values,
      modes: values.modes.map((m) => (m.name === "Summoner's Rift" ? { ...m, name: "The Rift" } : m)),
    }))
    const [after] = await db.select().from(tournaments).where(eq(tournaments.id, created.id))
    expect(after.rules.modeName).toBe("Summoner's Rift")
  })

  it("filters public tournaments by format and mode, and counts each format's", async () => {
    const game = await seedGame()
    const { format, mode } = await idsOf(game)
    const rift = await createTournamentFor(game, { format: "5v5", mode: "Summoner's Rift" })
    const aram5 = await createTournamentFor(game, { format: "5v5", mode: "ARAM" })
    const aram1 = await createTournamentFor(game, { format: "1v1", mode: "ARAM" })
    const list = async (filters: { formatId?: string; modeId?: string }) =>
      (await listPublicTournaments({ view: "upcoming", ...filters })).tournaments.map((t) => t.id).sort()

    expect(await list({})).toEqual([rift.id, aram5.id, aram1.id].sort())
    expect(await list({ formatId: format("5v5") })).toEqual([rift.id, aram5.id].sort())
    expect(await list({ modeId: mode("ARAM") })).toEqual([aram5.id, aram1.id].sort())
    expect(await list({ formatId: format("5v5"), modeId: mode("Summoner's Rift") })).toEqual([rift.id])
    const { formats, upcoming } = await getGame()
    expect(formats.map((f) => [f.name, f.upcoming])).toEqual([
      ["1v1", 1],
      ["2v2", 0],
      ["3v3", 0],
      ["5v5", 2],
    ])
    expect(upcoming).toBe(3)
  })

  it("pages public tournaments, every one on exactly one page even when they start together", async () => {
    const game = await seedGame()
    const startsAt = new Date(Date.now() + 7 * 24 * 3600_000)
    const made: string[] = []
    for (let i = 0; i < PUBLIC_TOURNAMENTS_PAGE_SIZE + 3; i++) {
      made.push((await createTournamentFor(game, { format: "1v1", startsAt })).id)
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

  it("locks the mode once players have registered", async () => {
    const game = await seedGame()
    const { mode } = await idsOf(game)
    const t = await createTournamentFor(game, { format: "5v5", mode: "Summoner's Rift" })
    await registerPaid(t, await createPlayer(game))

    const form = (await getTournamentFormValues(await managedByAdmin(t.id), TZ))!
    const input = tournamentInputSchema.parse({ ...form.values, modeId: mode("ARAM") })
    await expect(db.transaction((tx) => updateTournament(tx, t.id, input, TZ, new Date()))).rejects.toThrow(
      "Players have registered, so the format and game mode can't change."
    )
    // Everything else can still be edited.
    const unchanged = tournamentInputSchema.parse({ ...form.values, onlineDetails: "Lobby moved to Baseline #2" })
    await db.transaction((tx) => updateTournament(tx, t.id, unchanged, TZ, new Date()))
    const [after] = await db.select().from(tournaments).where(eq(tournaments.id, t.id))
    expect(after).toMatchObject({ onlineDetails: "Lobby moved to Baseline #2", modeId: mode("Summoner's Rift") })
  })

  it("edits modes: remaps formats, adds a mode for a brand-new format, retires a used mode", async () => {
    const game = await seedGame()
    const { mode } = await idsOf(game)
    await createTournamentFor(game, { format: "5v5", mode: "Summoner's Rift" })

    await resave((values) => ({
      ...values,
      // A new format, and a new mode that refers to it before either is saved.
      formats: [
        ...values.formats,
        { key: "new-6v6", name: "6v6", teamSize: 6, allowSolo: true, allowTeams: true, active: true },
      ],
      modes: [
        // Summoner's Rift is used by a tournament, so removing it only retires it.
        ...values.modes
          .filter((m) => m.name !== "Summoner's Rift")
          .map((m) => ({ ...m, formatKeys: m.formatKeys.filter((key) => key !== values.formats[0].key) })),
        { name: "URF", description: "Ultra rapid fire", active: true, formatKeys: ["new-6v6", values.formats[3].key] },
      ],
    }))

    expect(await modeMap(game.id)).toEqual({
      ARAM: { active: true, formats: ["2v2", "3v3", "5v5"] },
      "Summoner's Rift": { active: false, formats: ["5v5"] },
      URF: { active: true, formats: ["5v5", "6v6"] },
    })
    // Players only see active modes.
    expect((await getGame()).modes.map((m) => m.name)).toEqual(["ARAM", "URF"])

    // A retired mode can't host new tournaments.
    const { format } = await idsOf(game)
    await expect(create(tournamentInput(format("5v5"), mode("Summoner's Rift")))).rejects.toThrow(
      "Summoner's Rift is no longer offered. Pick another game mode."
    )

    // An unused mode is deleted outright, and a deleted format leaves no mapping behind.
    await resave((values) => ({
      ...values,
      formats: values.formats.filter((f) => f.name !== "6v6"),
      modes: values.modes
        .filter((m) => m.name !== "URF")
        .map((m) => ({ ...m, formatKeys: m.formatKeys.filter((key) => key !== format("6v6")) })),
    }))
    expect(await modeMap(game.id)).toEqual({
      ARAM: { active: true, formats: ["2v2", "3v3", "5v5"] },
      "Summoner's Rift": { active: false, formats: ["5v5"] },
    })
    const sixes = await db
      .select()
      .from(gameFormats)
      .where(and(eq(gameFormats.gameId, game.id), eq(gameFormats.name, "6v6")))
    expect(sixes).toHaveLength(0)
  })

  it("retires a format tournaments use instead of deleting it", async () => {
    const game = await seedGame()
    const { format } = await idsOf(game)
    await createTournamentFor(game, { format: "3v3" })

    await resave((values) => ({
      ...values,
      formats: values.formats.filter((f) => f.name !== "3v3" && f.name !== "2v2"),
      modes: values.modes.map((m) => ({
        ...m,
        formatKeys: m.formatKeys.filter((key) => key !== format("3v3") && key !== format("2v2")),
      })),
    }))
    const rows = await db.select().from(gameFormats).where(eq(gameFormats.gameId, game.id))
    expect(rows.map((f) => [f.name, f.active]).sort()).toEqual([
      ["1v1", true],
      ["3v3", false],
      ["5v5", true],
    ])
    expect((await getGame()).formats.map((f) => f.name)).toEqual(["1v1", "5v5"])
    await expect(create(tournamentInput(format("3v3"), null))).rejects.toThrow(
      "3v3 is no longer offered. Pick another format."
    )
  })

  it("renames and reorders ranks, but won't drop one players hold", async () => {
    const game = await seedGame()
    const gold = game.levels.find((l) => l.label === "Gold")!
    await createPlayer(game, { skill: gold.rank })

    await expect(
      resave((values) => ({ ...values, skillLevels: values.skillLevels.filter((l) => l.label !== "Gold") }))
    ).rejects.toThrow('1 player has the rank "Gold". Rename it instead, or move them to another rank first.')

    await resave((values) => ({
      ...values,
      skillLevels: [
        ...values.skillLevels.filter((l) => l.label !== "Master+"),
        { label: "Master" },
        { label: "Grandmaster" },
        { label: "Challenger" },
      ].map((l) => (l.label === "Gold" ? { ...l, label: "Gold (any division)" } : l)),
    }))
    const levels = await db
      .select({ id: skillLevels.id, label: skillLevels.label, rank: skillLevels.rank })
      .from(skillLevels)
      .where(eq(skillLevels.gameId, game.id))
      .orderBy(asc(skillLevels.rank))
    expect(levels.map((l) => l.label)).toEqual([
      "Iron",
      "Bronze",
      "Silver",
      "Gold (any division)",
      "Platinum",
      "Emerald",
      "Diamond",
      "Master",
      "Grandmaster",
      "Challenger",
    ])
    // The player keeps their rank through the rename.
    const [held] = await db.select({ id: playerGames.skillLevelId }).from(playerGames)
    expect(held.id).toBe(gold.id)
    expect(levels[3].id).toBe(gold.id)
  })

  it("scores best-of series, counting games won in player stats", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "1v1", mode: "ARAM", maxEntries: 2 })
    const [first, second] = [await createPlayer(game, { skill: 5 }), await createPlayer(game, { skill: 2 })]
    for (const player of [first, second]) await registerPaid(t, player)
    await generateBrackets(t.id, { actorId: null, auto: false }, new Date())
    const [division] = await divisionsOf(t.id)
    await publishDivision(t.id, division.id, null, new Date())

    // A series needs its games, and the winner has to have won more of them.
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
    await expect(attempt(undefined)).rejects.toThrow("Enter the games won")
    await expect(attempt({ mode: "series", a: 1, b: 2 })).rejects.toThrow("The winner must win more games")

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

  it("lets two modes swap names in one save", async () => {
    const game = await seedGame()
    await resave((values) => ({
      ...values,
      modes: values.modes.map((m) => ({ ...m, name: m.name === "ARAM" ? "Summoner's Rift" : "ARAM" })),
    }))
    expect(Object.keys(await modeMap(game.id))).toEqual(["Summoner's Rift", "ARAM"])
  })
})
