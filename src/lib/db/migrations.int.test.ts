// Migrations that move existing data replay here on scratch databases that
// still have the schema and data from before them:
// - 0009-0011 put existing sports under categories and tournaments under hosts.
// - 0013 makes Baseline League of Legends only, and every tournament online.
// - 0014 renames sports to games and adds Riot IDs.
// - 0016 completes profiles that were only missing a photo.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { Pool } from "pg"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

type Journal = { entries: { tag: string }[] }

/** A copy of the migrations folder with only the migrations before `tag`, or through it with `inclusive`. */
function migrationsBefore(tag: string, { inclusive = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "baseline-migrations-"))
  mkdirSync(path.join(dir, "meta"))
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as Journal
  const index = journal.entries.findIndex((entry) => entry.tag === tag)
  if (index < 0) throw new Error(`No migration ${tag}`)
  const entries = journal.entries.slice(0, inclusive ? index + 1 : index)
  writeFileSync(path.join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries }))
  for (const entry of entries) copyFileSync(`drizzle/${entry.tag}.sql`, path.join(dir, `${entry.tag}.sql`))
  return dir
}

/** A fresh database for one describe block, dropped afterwards. */
function scratchDatabase() {
  const name = `baseline_migrations_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
  const server = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  const folders: string[] = []
  const scratch = {
    pool: null as unknown as Pool,
    /** Runs the migrations before `tag` (or through it, with `inclusive`). */
    async migrateBefore(tag: string, options?: { inclusive?: boolean }) {
      const folder = migrationsBefore(tag, options)
      folders.push(folder)
      await migrate(drizzle({ client: scratch.pool, casing: "snake_case" }), { migrationsFolder: folder })
    },
    async migrateAll() {
      await migrate(drizzle({ client: scratch.pool, casing: "snake_case" }), { migrationsFolder: "drizzle" })
    },
  }

  beforeAll(async () => {
    await server.query(`create database "${name}"`)
    const url = new URL(process.env.DATABASE_URL!)
    url.pathname = `/${name}`
    scratch.pool = new Pool({ connectionString: url.toString(), max: 2 })
  })

  afterAll(async () => {
    await scratch.pool?.end()
    await server.query(`drop database if exists "${name}"`)
    await server.end()
    for (const folder of folders) rmSync(folder, { recursive: true, force: true })
  })

  return scratch
}

describe("the hosts and categories migrations", () => {
  const scratch = scratchDatabase()

  it("files existing sports under categories and puts existing tournaments under the official host", async () => {
    await scratch.migrateBefore("0009_hosts_and_categories")
    const { pool } = scratch

    // Data from before hosts and categories existed.
    const { rows: sportRows } = await pool.query<{ id: string; slug: string }>(`
      insert into sports (slug, name, icon_key, scoring_mode, matchmaking)
      values ('league-of-legends', 'League of Legends', 'esports', 'series', '{}'),
             ('basketball', 'Basketball', 'basketball', 'points', '{}')
      returning id, slug`)
    const basketball = sportRows.find((s) => s.slug === "basketball")!
    const { rows: formatRows } = await pool.query<{ id: string }>(
      `insert into sport_formats (sport_id, name, team_size) values ($1, '1v1', 1) returning id`,
      [basketball.id]
    )
    await pool.query(
      `insert into tournaments (slug, name, sport_id, format_id, status, starts_at, venue_name, max_entries, registration_deadline, rules, canceled_at)
       values ('open-run', 'Open Run', $1, $2, 'published', now() + interval '7 days', 'Gym', 8, now() + interval '6 days', '{}', null),
              ('rained-out', 'Rained Out', $1, $2, 'canceled', now() - interval '7 days', 'Gym', 8, now() - interval '8 days', '{}', now() - interval '9 days')`,
      [basketball.id, formatRows[0].id]
    )

    await scratch.migrateBefore("0011_hosts_required", { inclusive: true })

    const { rows: filed } = await pool.query(
      `select s.slug as sport, c.slug as category from sports s join categories c on c.id = s.category_id order by s.slug`
    )
    expect(filed).toEqual([
      { sport: "basketball", category: "sports" },
      { sport: "league-of-legends", category: "esports" },
    ])
    const { rows: officials } = await pool.query(`select id, handle, verified from hosts where official`)
    expect(officials).toEqual([{ id: expect.any(String), handle: "homecourt", verified: true }])
    const { rows: hosted } = await pool.query(`select slug, host_id, cancel_kind from tournaments order by slug`)
    expect(hosted).toEqual([
      { slug: "open-run", host_id: officials[0].id, cancel_kind: null },
      { slug: "rained-out", host_id: officials[0].id, cancel_kind: "admin" },
    ])

    // From now on every tournament needs a host.
    await expect(
      pool.query(
        `insert into tournaments (slug, name, sport_id, format_id, starts_at, venue_name, max_entries, registration_deadline, rules)
         values ('no-host', 'No Host', $1, $2, now(), 'Gym', 8, now(), '{}')`,
        [basketball.id, formatRows[0].id]
      )
    ).rejects.toThrow(/host_id/)
  })
})

describe("the esports-only migration", () => {
  const scratch = scratchDatabase()

  it("keeps only League of Legends, moves venues into join details and drops sport-only data", async () => {
    await scratch.migrateBefore("0013_esports_only")
    const { pool } = scratch
    const one = async <T>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0] as T

    const { id: hostId } = await one<{ id: string }>(`select id from hosts where official`)
    const categoryId = async (slug: string) =>
      (await one<{ id: string }>(`select id from categories where slug = $1`, [slug])).id
    const oldMatchmaking = {
      weights: { skill: 4, experience: 1, height: 3, weight: 0, age: 1 },
      heightDirection: "higher",
      weightDirection: "higher",
      agePeak: 27,
    }
    const sport = async (slug: string, name: string, category: string, scoring: string) =>
      (
        await one<{ id: string }>(
          `insert into sports (slug, name, category_id, icon_key, scoring_mode, matchmaking)
           values ($1, $2, $3, 'trophy', $4, $5) returning id`,
          [slug, name, await categoryId(category), scoring, JSON.stringify(oldMatchmaking)]
        )
      ).id
    const league = await sport("league-of-legends", "League of Legends", "esports", "series")
    const basketball = await sport("basketball", "Basketball", "sports", "points")

    const format = async (sportId: string) =>
      (
        await one<{ id: string }>(
          `insert into sport_formats (sport_id, name, team_size) values ($1, '1v1', 1) returning id`,
          [sportId]
        )
      ).id
    const level = async (sportId: string) =>
      (
        await one<{ id: string }>(
          `insert into skill_levels (sport_id, label, rank) values ($1, 'Gold', 0) returning id`,
          [sportId]
        )
      ).id
    const [leagueFormat, hoopsFormat, leagueLevel, hoopsLevel] = await Promise.all([
      format(league),
      format(basketball),
      level(league),
      level(basketball),
    ])

    // A League of Legends player, and a player who only ever played basketball.
    for (const [id, sportId, levelId] of [
      ["gamer", league, leagueLevel],
      ["hooper", basketball, hoopsLevel],
    ]) {
      await pool.query(`insert into "user" (id, name, email) values ($1, $1, $1 || '@example.com')`, [id])
      await pool.query(
        `insert into player_profiles (user_id, handle, full_name, birth_date, height_in, weight_lb, completed_at)
         values ($1, $1, $1, '2000-01-01', 70, 160, now())`,
        [id]
      )
      await pool.query(
        `insert into player_sports (user_id, sport_id, debut_year, skill_level_id) values ($1, $2, 2018, $3)`,
        [id, sportId, levelId]
      )
    }

    const rules = JSON.stringify({
      formatName: "1v1",
      teamSize: 1,
      scoringMode: "series",
      usesWeightClasses: false,
      safetyRules: null,
      matchmaking: oldMatchmaking,
    })
    const tournament = (slug: string, sportId: string, formatId: string, where: string) =>
      pool.query(
        `insert into tournaments (slug, name, host_id, sport_id, format_id, starts_at, max_entries, registration_deadline, rules, ${where})
         values ($1, $1, $2, $3, $4, now() + interval '7 days', 8, now() + interval '6 days', $5, $6, $7)`,
        where === "location_kind, online_details"
          ? [slug, hostId, sportId, formatId, rules, "online", "discord.gg/baseline"]
          : [slug, hostId, sportId, formatId, rules, "Respawn Lounge", "12 Main St"]
      )
    await tournament("lol-lan", league, leagueFormat, "venue_name, address")
    await tournament("lol-online", league, leagueFormat, "location_kind, online_details")
    await tournament("hoops", basketball, hoopsFormat, "venue_name, address")

    await scratch.migrateBefore("0013_esports_only", { inclusive: true })

    expect((await pool.query(`select slug, matchmaking from sports`)).rows).toEqual([
      { slug: "league-of-legends", matchmaking: { weights: { skill: 4, experience: 1 } } },
    ])
    const { rows: left } = await pool.query(`select slug, online_details, rules from tournaments order by slug`)
    expect(left.map((t) => [t.slug, t.online_details])).toEqual([
      ["lol-lan", "Played at Respawn Lounge, 12 Main St"],
      ["lol-online", "discord.gg/baseline"],
    ])
    expect(left[0].rules).toEqual({
      formatName: "1v1",
      teamSize: 1,
      matchmaking: { weights: { skill: 4, experience: 1 } },
    })
    // The basketball-only player finishes their profile again, with League of Legends details.
    const { rows: profiles } = await pool.query(
      `select user_id, completed_at is not null as completed from player_profiles order by user_id`
    )
    expect(profiles).toEqual([
      { user_id: "gamer", completed: true },
      { user_id: "hooper", completed: false },
    ])
    expect((await pool.query(`select user_id from player_sports`)).rows).toEqual([{ user_id: "gamer" }])
    expect((await pool.query(`select handle, name from hosts where official`)).rows).toEqual([
      { handle: "baseline", name: "Baseline" },
    ])
    const { rows: gone } = await pool.query(
      `select to_regclass('categories') as categories, to_regclass('sport_waivers') as waivers, to_regclass('weight_classes') as weight_classes`
    )
    expect(gone).toEqual([{ categories: null, waivers: null, weight_classes: null }])

    // From now on every tournament says how to join.
    await expect(
      pool.query(
        `insert into tournaments (slug, name, host_id, sport_id, format_id, starts_at, max_entries, registration_deadline, rules)
         values ('nowhere', 'Nowhere', $1, $2, $3, now(), 8, now(), '{}')`,
        [hostId, league, leagueFormat]
      )
    ).rejects.toThrow(/online_details/)
  })
})

describe("the games migration", () => {
  const scratch = scratchDatabase()

  it("renames sports to games without losing anything, and gives each Riot ID to one player", async () => {
    await scratch.migrateBefore("0014_games_and_riot_ids")
    const { pool } = scratch
    const one = async <T>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0] as T

    const { id: hostId } = await one<{ id: string }>(`select id from hosts where official`)
    const { id: league } = await one<{ id: string }>(
      `insert into sports (slug, name, matchmaking) values ('league-of-legends', 'League of Legends', '{"weights":{"skill":5,"experience":2}}') returning id`
    )
    const { id: formatId } = await one<{ id: string }>(
      `insert into sport_formats (sport_id, name, team_size) values ($1, '5v5', 5) returning id`,
      [league]
    )
    const { id: modeId } = await one<{ id: string }>(
      `insert into sport_modes (sport_id, name) values ($1, 'ARAM') returning id`,
      [league]
    )
    await pool.query(`insert into sport_mode_formats (mode_id, format_id) values ($1, $2)`, [modeId, formatId])
    const { id: levelId } = await one<{ id: string }>(
      `insert into skill_levels (sport_id, label, rank) values ($1, 'Gold', 0) returning id`,
      [league]
    )
    for (const id of ["ahri", "zed"]) {
      await pool.query(`insert into "user" (id, name, email) values ($1, $1, $1 || '@example.com')`, [id])
      await pool.query(
        `insert into player_profiles (user_id, handle, full_name, birth_date, completed_at) values ($1, $1, $1, '2000-01-01', now())`,
        [id]
      )
      await pool.query(
        `insert into player_sports (user_id, sport_id, debut_year, skill_level_id, position) values ($1, $2, 2018, $3, 'Mid')`,
        [id, league, levelId]
      )
    }
    await pool.query(
      `insert into tournaments (slug, name, host_id, sport_id, format_id, mode_id, starts_at, max_entries, registration_deadline, rules, online_details)
       values ('cup', 'Cup', $1, $2, $3, $4, now(), 8, now(), $5, 'discord.gg/baseline')`,
      [hostId, league, formatId, modeId, JSON.stringify({ sportName: "League of Legends", formatName: "5v5" })]
    )

    await scratch.migrateAll()

    expect((await pool.query(`select id, slug from games`)).rows).toEqual([{ id: league, slug: "league-of-legends" }])
    expect((await pool.query(`select game_id, name from game_formats`)).rows).toEqual([
      { game_id: league, name: "5v5" },
    ])
    expect((await pool.query(`select game_id, name from game_modes`)).rows).toEqual([{ game_id: league, name: "ARAM" }])
    expect((await pool.query(`select mode_id, format_id from game_mode_formats`)).rows).toEqual([
      { mode_id: modeId, format_id: formatId },
    ])
    expect((await pool.query(`select game_id from skill_levels`)).rows).toEqual([{ game_id: league }])
    expect(
      (await pool.query(`select user_id, game_id, position, riot_id from player_games order by user_id`)).rows
    ).toEqual([
      { user_id: "ahri", game_id: league, position: "Mid", riot_id: null },
      { user_id: "zed", game_id: league, position: "Mid", riot_id: null },
    ])
    expect(await one(`select game_id, rules from tournaments`)).toEqual({
      game_id: league,
      rules: { gameName: "League of Legends", formatName: "5v5" },
    })
    const { rows: leftovers } = await pool.query(
      `select table_name from information_schema.tables where table_schema = 'public' and table_name like '%sport%'
       union all select table_name || '.' || column_name from information_schema.columns where table_schema = 'public' and column_name like '%sport%'`
    )
    expect(leftovers).toEqual([])

    // A Riot ID belongs to one player, whatever its case.
    await pool.query(`update player_games set riot_id = 'Faker#KR1' where user_id = 'ahri'`)
    await expect(pool.query(`update player_games set riot_id = 'faker#kr1' where user_id = 'zed'`)).rejects.toThrow(
      /player_games_riot_id_idx/
    )
  })
})

describe("the optional photo migration", () => {
  const scratch = scratchDatabase()

  it("completes profiles that were only missing a photo, and leaves the rest alone", async () => {
    await scratch.migrateBefore("0016_photo_optional")
    const { pool } = scratch
    const one = async <T>(text: string, values: unknown[] = []) => (await pool.query(text, values)).rows[0] as T

    const { id: game } = await one<{ id: string }>(
      `insert into games (slug, name, matchmaking) values ('league-of-legends', 'League of Legends', '{"weights":{"skill":5,"experience":2}}') returning id`
    )
    const { id: level } = await one<{ id: string }>(
      `insert into skill_levels (game_id, label, rank) values ($1, 'Gold', 0) returning id`,
      [game]
    )
    // No photo but their rank: complete now. No rank yet: still onboarding. Already complete: unchanged.
    const people = [
      { id: "nophoto", rank: true, completedAt: null },
      { id: "norank", rank: false, completedAt: null },
      { id: "done", rank: true, completedAt: "2026-01-02T03:04:05Z" },
    ]
    for (const p of people) {
      await pool.query(`insert into "user" (id, name, email) values ($1, $1, $1 || '@example.com')`, [p.id])
      await pool.query(
        `insert into player_profiles (user_id, handle, full_name, birth_date, completed_at) values ($1, $1, $1, '2000-01-01', $2)`,
        [p.id, p.completedAt]
      )
      if (p.rank) {
        await pool.query(
          `insert into player_games (user_id, game_id, debut_year, skill_level_id) values ($1, $2, 2018, $3)`,
          [p.id, game, level]
        )
      }
    }

    await scratch.migrateAll()

    const { rows } = await pool.query<{ user_id: string; completed_at: Date | null }>(
      `select user_id, completed_at from player_profiles order by user_id`
    )
    const completed = Object.fromEntries(rows.map((r) => [r.user_id, r.completed_at]))
    expect(completed.nophoto).toBeInstanceOf(Date)
    expect(completed.norank).toBeNull()
    expect(completed.done).toEqual(new Date("2026-01-02T03:04:05Z"))
  })
})
