import { env, isProduction } from "@/lib/env"
import { releaseExpiredHolds } from "@/server/services/payments"
import { runDeadlineAutomation } from "@/server/services/automation"

/**
 * Periodic housekeeping (Vercel Cron, see vercel.json). Nothing depends on its
 * timing: the same work also runs lazily when pages are viewed.
 */
export async function GET(request: Request) {
  const authorized = env.CRON_SECRET
    ? request.headers.get("authorization") === `Bearer ${env.CRON_SECRET}`
    : !isProduction
  if (!authorized) return new Response("Unauthorized", { status: 401 })
  const now = new Date()
  const released = await releaseExpiredHolds(now)
  const generated = await runDeadlineAutomation(now)
  return Response.json({ ok: true, releasedHolds: released, generatedBrackets: generated })
}
