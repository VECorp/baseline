import "server-only"

import { and, eq, isNull } from "drizzle-orm"

import { HostStrikeEmail } from "@/emails/host-standing-emails"
import { db, type Executor } from "@/lib/db"
import { hostStrikes, hosts, tournaments } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { formatDate, pluralize } from "@/lib/format"
import { manageHostPath } from "@/lib/hosts/paths"
import {
  countActiveStrikes,
  PAUSED_BY_STRIKES,
  STRIKE_MONTHS,
  STRIKES_TO_PAUSE,
  strikeExpiresAt,
  type StrikeKind,
} from "@/lib/hosts/strikes"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { getAppTimezone } from "@/server/queries/settings"
import { hostRunners } from "./notifications"
import { notify } from "./notify"

/** A host's strikes nobody voided (strikeCounts decides which still count). */
async function unvoidedStrikes(tx: Executor, hostId: string) {
  return tx
    .select({ createdAt: hostStrikes.createdAt, voidedAt: hostStrikes.voidedAt })
    .from(hostStrikes)
    .where(and(eq(hostStrikes.hostId, hostId), isNull(hostStrikes.voidedAt)))
}

/** Locks a host's row: its strikes and standing change one at a time, so two strikes at once can't both miss the pause. */
async function lockHost(tx: Executor, hostId: string) {
  const [host] = await tx
    .select({ id: hosts.id, name: hosts.name, handle: hosts.handle, official: hosts.official, status: hosts.status })
    .from(hosts)
    .where(eq(hosts.id, hostId))
    .for("update")
    .limit(1)
  if (!host) throw new ActionError(NOT_FOUND)
  return host
}

export type RecordedStrike = {
  strikeId: string
  hostId: string
  tournamentId: string
  /** Why, as the host reads it, e.g. "A player's report was upheld: Prize not delivered". */
  reason: string
  /** What the admin wrote, if anything. */
  message: string | null
  activeStrikes: number
  /** This strike paused the host. */
  paused: boolean
  createdAt: Date
}

/**
 * Gives a host a strike for one of its tournaments, inside the caller's
 * transaction: at most one of each kind per tournament, and none for
 * Baseline's own host. The one that makes two in 12 months pauses the host
 * until an admin reviews them. Returns null when nothing was added; tell the
 * host with notifyStrike once the transaction commits.
 */
export async function recordStrike(
  tx: Executor,
  {
    hostId,
    tournamentId,
    kind,
    reason,
    note,
    message = null,
  }: {
    hostId: string
    tournamentId: string
    kind: StrikeKind
    /** Why, as the host reads it. */
    reason: string
    /** Kept with the strike, for admins, e.g. "Prize not delivered: the shirts never came". */
    note: string
    message?: string | null
  },
  now: Date
): Promise<RecordedStrike | null> {
  const host = await lockHost(tx, hostId)
  if (host.official) return null
  const [strike] = await tx
    .insert(hostStrikes)
    .values({ hostId, tournamentId, kind, note, createdAt: now })
    .onConflictDoNothing()
    .returning({ id: hostStrikes.id })
  if (!strike) return null
  const activeStrikes = countActiveStrikes(await unvoidedStrikes(tx, hostId), now)
  const paused = host.status === "active" && activeStrikes >= STRIKES_TO_PAUSE
  if (paused) {
    await tx
      .update(hosts)
      .set({ status: "paused", statusReason: PAUSED_BY_STRIKES, statusChangedAt: now })
      .where(eq(hosts.id, hostId))
  }
  return { strikeId: strike.id, hostId, tournamentId, reason, message, activeStrikes, paused, createdAt: now }
}

/** Where a host stands after a strike, in words. */
function standingAfter(hostName: string, { activeStrikes, paused }: RecordedStrike) {
  const strikes = pluralize(activeStrikes, "strike")
  if (paused) {
    return `With ${strikes} in ${STRIKE_MONTHS} months, ${hostName} is paused until Baseline reviews them. Its tournaments keep running, but it can't create or publish new ones until then.`
  }
  if (activeStrikes >= STRIKES_TO_PAUSE) return `${hostName} has ${strikes} in the last ${STRIKE_MONTHS} months.`
  return `${hostName} has ${strikes} in the last ${STRIKE_MONTHS} months. A second one pauses it until Baseline reviews them.`
}

/** Tells the host's owners and co-hosts about a strike (and the pause it caused), by email and in the app. */
export async function notifyStrike(strike: RecordedStrike) {
  const [row] = await db
    .select({ hostName: hosts.name, handle: hosts.handle, tournamentName: tournaments.name })
    .from(hosts)
    .innerJoin(tournaments, eq(tournaments.id, strike.tournamentId))
    .where(eq(hosts.id, strike.hostId))
    .limit(1)
  if (!row) return
  const timezone = await getAppTimezone()
  const path = manageHostPath(row.handle)
  const countsUntil = formatDate(strikeExpiresAt(strike.createdAt), timezone, {
    month: "long",
    day: "numeric",
    year: "numeric",
  })
  const title = strike.paused ? `${row.hostName} is paused` : `${row.hostName} got a strike`
  const standing = standingAfter(row.hostName, strike)
  for (const person of await hostRunners(strike.hostId)) {
    await notify({
      userId: person.id,
      kind: "host",
      title,
      body: `A strike for ${row.tournamentName}. ${strike.reason}. ${standing}`,
      href: path,
      email: {
        to: person.email,
        subject: title,
        react: HostStrikeEmail({
          hostName: row.hostName,
          tournamentName: row.tournamentName,
          reason: strike.reason,
          message: strike.message,
          standing,
          paused: strike.paused,
          countsUntil,
          url: `${env.APP_URL}${path}`,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
}

/**
 * Voids a strike (e.g. after a real emergency), with a note for admins. A host
 * that strikes paused is active again once fewer than two count.
 */
export async function voidStrike(strikeId: string, note: string, actorId: string, now: Date) {
  const voided = await db.transaction(async (tx) => {
    const [found] = await tx
      .select({ hostId: hostStrikes.hostId })
      .from(hostStrikes)
      .where(eq(hostStrikes.id, strikeId))
      .limit(1)
    if (!found) throw new ActionError(NOT_FOUND)
    const host = await lockHost(tx, found.hostId)
    // Read again under the host's lock: someone may have voided it a moment ago.
    const [strike] = await tx
      .select({ voidedAt: hostStrikes.voidedAt, tournamentName: tournaments.name })
      .from(hostStrikes)
      .innerJoin(tournaments, eq(tournaments.id, hostStrikes.tournamentId))
      .where(eq(hostStrikes.id, strikeId))
      .limit(1)
    if (strike.voidedAt) throw new ActionError("That strike was already voided.")
    await tx
      .update(hostStrikes)
      .set({ voidedAt: now, voidedBy: actorId, voidNote: note })
      .where(eq(hostStrikes.id, strikeId))
    const activeStrikes = countActiveStrikes(await unvoidedStrikes(tx, host.id), now)
    const reinstated = host.status === "paused" && activeStrikes < STRIKES_TO_PAUSE
    if (reinstated) {
      await tx
        .update(hosts)
        .set({ status: "active", statusReason: null, statusChangedAt: now })
        .where(eq(hosts.id, host.id))
    }
    return { host, tournamentName: strike.tournamentName, activeStrikes, reinstated }
  })

  const { host, tournamentName, reinstated } = voided
  for (const person of await hostRunners(host.id)) {
    await notify({
      userId: person.id,
      kind: "host",
      title: reinstated ? `${host.name} is active again` : `A strike was voided`,
      body: `Baseline voided the strike ${host.name} got for ${tournamentName}.${
        reinstated ? " You can create and publish tournaments again." : ""
      }`,
      href: manageHostPath(host.handle),
      email: null,
    })
  }
  return { hostName: host.name, activeStrikes: voided.activeStrikes, reinstated }
}
