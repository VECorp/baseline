import "server-only"

import { eq } from "drizzle-orm"

import { db } from "@/lib/db"
import { hosts, tournamentReports, tournaments } from "@/lib/db/schema"
import { REPORT_REASON_LABEL } from "@/lib/hosts/reports"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { notify } from "./notify"
import { notifyStrike, recordStrike, type RecordedStrike } from "./strikes"

/**
 * An admin's answer to a player's report. Upholding it gives the host a strike
 * for the tournament (one per tournament, however many reports agree; none for
 * Baseline's own), which can pause the host. `note` is for admins, or with an
 * upheld report, a message to the host that goes with the strike.
 */
export async function resolveReport(
  reportId: string,
  { outcome, note }: { outcome: "dismissed" | "upheld"; note: string | null },
  actorId: string,
  now: Date
) {
  const resolved = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ status: tournamentReports.status })
      .from(tournamentReports)
      .where(eq(tournamentReports.id, reportId))
      .for("update")
      .limit(1)
    if (!locked) throw new ActionError(NOT_FOUND)
    if (locked.status !== "open") throw new ActionError("Someone already resolved this report.")
    const [report] = await tx
      .select({
        reporterId: tournamentReports.reporterId,
        reason: tournamentReports.reason,
        tournamentId: tournaments.id,
        tournamentName: tournaments.name,
        slug: tournaments.slug,
        hostId: hosts.id,
        hostName: hosts.name,
        official: hosts.official,
      })
      .from(tournamentReports)
      .innerJoin(tournaments, eq(tournaments.id, tournamentReports.tournamentId))
      .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
      .where(eq(tournamentReports.id, reportId))
      .limit(1)
    await tx
      .update(tournamentReports)
      .set({ status: outcome, resolvedBy: actorId, resolvedAt: now, resolutionNote: note })
      .where(eq(tournamentReports.id, reportId))
    let strike: RecordedStrike | null = null
    if (outcome === "upheld") {
      const reason = REPORT_REASON_LABEL[report.reason]
      strike = await recordStrike(
        tx,
        {
          hostId: report.hostId,
          tournamentId: report.tournamentId,
          kind: "upheld_report",
          reason: `A player's report was upheld: ${reason}`,
          note: note ? `${reason}: ${note}` : reason,
          message: note,
        },
        now
      )
    }
    return { report, strike }
  })

  const { report, strike } = resolved
  if (strike) await notifyStrike(strike)
  await notify({
    userId: report.reporterId,
    kind: "report",
    title: `We reviewed your report about ${report.tournamentName}`,
    body:
      outcome === "upheld"
        ? report.official
          ? "Thanks for telling us. We agree something went wrong, and we're following up on it."
          : `Thanks for telling us. We agree, and ${report.hostName} got a strike for it.`
        : "Thanks for telling us. We looked into it and didn't find a problem with how it was run.",
    href: `/tournaments/${report.slug}`,
    email: null,
  })
  return { outcome, strike: strike ? { paused: strike.paused, activeStrikes: strike.activeStrikes } : null }
}
