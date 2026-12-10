/**
 * Seeds the baseline: settings, League of Legends (with its starting formats,
 * game modes, ranks and roles) and Baseline's official host. Safe to run
 * repeatedly: it only adds what's missing, so admins' changes under Admin >
 * Game are left alone.
 *
 *   pnpm db:seed           # the baseline
 *   pnpm db:seed --demo    # also demo players, a host, tournaments, results and reports (dev only)
 */
import "./load-env"

import { pool } from "@/lib/db"
import { GAME } from "@/lib/game/league-of-legends"
import { ensureBaseline } from "@/server/services/baseline"

async function main() {
  await ensureBaseline()
  console.log(`= ${GAME.name}, settings and the official host`)

  if (process.argv.includes("--demo")) {
    const { seedDemo } = await import("./seed-demo")
    await seedDemo()
    const { seedDemoHosts } = await import("./seed-demo-hosts")
    await seedDemoHosts()
    const { seedDemoTournaments } = await import("./seed-demo-tournaments")
    await seedDemoTournaments()
    const { seedDemoReports } = await import("./seed-demo-reports")
    await seedDemoReports()
  }
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error)
    await pool.end()
    process.exit(1)
  })
