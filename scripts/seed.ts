/**
 * Seeds the baseline: settings, tennis (with its starting formats,
 * court surfaces, ratings and hands) and Baseline's official host. Safe to run
 * repeatedly: it only adds what's missing, so admins' changes under Admin >
 * Game are left alone.
 *
 *   pnpm db:seed           # the baseline
 *   pnpm db:seed --demo    # also demo players, a host, tournaments, results and reports (dev only)
 */
import "./load-env"

import { db, pool } from "@/lib/db"
import { GAME } from "@/lib/game/tennis"
import { ensureBaseline } from "@/server/services/baseline"
import { replayAllRatings } from "@/server/services/ratings"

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
    const { seedDemoNews } = await import("./seed-demo-news")
    await seedDemoNews()
    const { seedDemoPartners } = await import("./seed-demo-partners")
    await seedDemoPartners()
  }

  // Ratings are derived from results, so rebuilding them is always safe (and needed after a rating migration).
  await db.transaction((tx) => replayAllRatings(tx, new Date()))
  console.log("= Baseline Ratings rebuilt from results")
}

main()
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error)
    await pool.end()
    process.exit(1)
  })
