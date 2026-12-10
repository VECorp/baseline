/**
 * `pnpm dev`: the one command to run Baseline locally.
 *
 * The first run sets everything up: .env.local with a fresh secret, the
 * database and email catcher (Docker), migrations, demo data and a local admin.
 * Later runs just check those and start the app. Set NO_OPEN=1 to skip opening
 * the browser (the end-to-end tests do). Set PORT to run a second copy, e.g. from
 * a git worktree (PORT=3601 pnpm dev).
 *
 * On Linux the dev server gets a memory cap (DEV_MEMORY_MAX, default 6G): Turbopack
 * can grow past 7 GB, and two of them plus a test browser once froze the machine.
 * Past the cap only the dev server is stopped; run pnpm dev again to restart it.
 */
import { spawn, spawnSync, type SpawnSyncReturns } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

import nextEnv from "@next/env"
import { Client } from "pg"

const PORT = Number(process.env.PORT) || 3600
const APP = `http://localhost:${PORT}`
const windows = process.platform === "win32"

const say = (message: string) => console.log(`\x1b[1m[baseline]\x1b[0m ${message}`)

function fail(message: string, output?: SpawnSyncReturns<string>): never {
  if (output) process.stderr.write(`${output.stdout ?? ""}${output.stderr ?? ""}`)
  console.error(`\n\x1b[31m[baseline]\x1b[0m ${message}`)
  process.exit(1)
}

/** Runs a command quietly, showing its output only if it fails. */
function quietly(command: string, args: string[], failure: string) {
  const result = spawnSync(command, args, { encoding: "utf8", shell: windows })
  if (result.status !== 0) fail(failure, result)
}

// The systemd scope the dev server runs in on Linux, which holds its memory cap.
const SCOPE = `baseline-dev-${PORT}.scope`
const systemctl = (...args: string[]) => spawnSync("systemctl", ["--user", ...args], { encoding: "utf8" })
const capped =
  process.platform === "linux" && spawnSync("systemd-run", ["--user", "--scope", "--quiet", "true"]).status === 0

/** The command that starts Next, inside its memory-capped scope where one is available. */
function nextDevCommand(): [string, string[]] {
  const args = ["dev", "-p", String(PORT)]
  if (!capped) return ["pnpm", ["exec", "next", ...args]]
  // A scope that went over the cap last time stays behind as failed and would block the name.
  systemctl("reset-failed", SCOPE)
  const max = process.env.DEV_MEMORY_MAX ?? "6G"
  const scope = ["--user", "--scope", "--quiet", `--unit=${SCOPE}`, "-p", `MemoryMax=${max}`, "-p", "MemorySwapMax=0"]
  // Next directly, not through pnpm, which hangs instead of exiting when the cap stops Next.
  return ["systemd-run", [...scope, "node_modules/.bin/next", ...args]]
}

const wentOverCap = () => capped && systemctl("show", "-p", "Result", "--value", SCOPE).stdout.trim() === "oom-kill"

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const dockerReady = () => spawnSync("docker", ["info"], { stdio: "ignore", shell: windows }).status === 0

async function isServing() {
  try {
    return (await fetch(APP, { signal: AbortSignal.timeout(5000) })).ok
  } catch {
    return false
  }
}

function openBrowser() {
  if (process.env.NO_OPEN || process.env.CI) return
  const opener = process.platform === "darwin" ? "open" : windows ? "start" : "xdg-open"
  spawn(opener, [APP], { stdio: "ignore", detached: true, shell: windows }).unref()
}

function banner(admin: boolean) {
  console.log(`
  \x1b[1mBaseline is running at ${APP}\x1b[0m
${admin ? "  Admin    admin@baseline.local / admin-password-1\n" : ""}  Player   ethan.mensah@demo.baseline.local / demo-password
  Host     jordan.rivera@demo.baseline.local / demo-password (owns Late Night Rift)
  Email    http://localhost:3612 (everything the app sends lands here)

  Press Ctrl+C to stop.
`)
}

async function databaseReachable() {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 })
  try {
    await client.connect()
    return true
  } catch {
    return false
  } finally {
    await client.end().catch(() => {})
  }
}

async function startDocker() {
  if (!dockerReady() && process.platform === "darwin") {
    say("Starting Docker Desktop...")
    spawnSync("open", ["-a", "Docker"])
    for (let waited = 0; waited < 120 && !dockerReady(); waited += 2) await sleep(2000)
  }
  if (!dockerReady()) fail("Docker isn't running. Start Docker Desktop, then run pnpm dev again.")
  say("Starting the database...")
  quietly("docker", ["compose", "up", "-d", "--wait"], "Couldn't start the database (docker compose up).")
}

async function main() {
  if (await isServing()) {
    say(`Already running at ${APP}`)
    openBrowser()
    return
  }

  // 1. Settings: a fresh .env.local the first time.
  if (!existsSync(".env.local")) {
    const example = readFileSync(".env.example", "utf8")
    const secret = randomBytes(32).toString("base64")
    writeFileSync(".env.local", example.replace(/^BETTER_AUTH_SECRET=.*$/m, `BETTER_AUTH_SECRET=${secret}`))
    say("Created .env.local")
  } else {
    // Before the rename, local settings pointed at the "baseline" database, which docker compose no longer creates.
    const local = readFileSync(".env.local", "utf8")
    const renamed = local
      .replaceAll(
        "postgres://baseline:baseline@localhost:3610/baseline",
        "postgres://baseline:baseline@localhost:3610/baseline"
      )
      .replace('EMAIL_FROM="Homecourt <hello@baseline.local>"', 'EMAIL_FROM="Baseline <hello@baseline.local>"')
    if (renamed !== local) {
      writeFileSync(".env.local", renamed)
      say("Pointed .env.local at the baseline database (a fresh one: demo data is added again)")
    }
  }
  // A second copy on another port links back to itself, not to the copy on 3600.
  if (PORT !== 3600) process.env.APP_URL ??= APP
  nextEnv.loadEnvConfig(process.cwd(), true)

  // 2. Docker: the database and the email catcher, unless a database is already there to use
  // (one started some other way, e.g. on a machine without Docker).
  if (await databaseReachable()) {
    say("Using the database that's already running.")
  } else {
    await startDocker()
  }

  // 3. Database: latest schema, and demo data the first time.
  quietly("pnpm", ["exec", "drizzle-kit", "migrate"], "Database migrations failed.")
  const db = new Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  const { rows } = await db.query<{ n: number }>("select count(*)::int as n from games")
  if (rows[0].n === 0) {
    say("First run: adding League of Legends, demo players and tournaments...")
    quietly("pnpm", ["db:seed", "--demo"], "Couldn't add the demo data (pnpm db:seed --demo).")
  }
  const admin = await db.query(`select 1 from "user" where email = 'admin@baseline.local'`)
  await db.end()

  // 4. The app. Ctrl+C reaches Next directly; we exit when it does.
  say("Starting the app...")
  const [command, args] = nextDevCommand()
  const next = spawn(command, args, { stdio: "inherit", shell: windows })
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => next.kill(signal))
  next.on("exit", (code) => {
    if (wentOverCap()) fail("The app went over its memory cap (DEV_MEMORY_MAX) and was stopped. Run pnpm dev again.")
    process.exit(code ?? 0)
  })
  for (let waited = 0; waited < 120 && !(await isServing()); waited++) await sleep(1000)
  banner(Boolean(admin.rowCount))
  openBrowser()
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)))
