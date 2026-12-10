import "server-only"

import { eq } from "drizzle-orm"

import { HostReinstatedEmail, HostSuspendedEmail, TournamentMovedEmail } from "@/emails/host-standing-emails"
import { db, type Executor } from "@/lib/db"
import { appSettings, hosts, tournaments } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { manageHostPath, manageTournamentPath } from "@/lib/hosts/paths"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { hostRunners, hostTeam } from "./notifications"
import { notify } from "./notify"

// What Baseline admins do to hosts: vouch for them (verify), suspend and
// reinstate them, and move a tournament from one host to another.

/** Locks a community host's row (Baseline's own host is always verified and active). */
async function lockCommunityHost(tx: Executor, hostId: string) {
  const [host] = await tx
    .select({
      id: hosts.id,
      name: hosts.name,
      handle: hosts.handle,
      official: hosts.official,
      status: hosts.status,
      verified: hosts.verified,
    })
    .from(hosts)
    .where(eq(hosts.id, hostId))
    .for("update")
    .limit(1)
  if (!host) throw new ActionError(NOT_FOUND)
  if (host.official) throw new ActionError("Baseline's own host is always verified and active.")
  return host
}

/** Gives a host the verified badge (it can create tournaments while hosting is invite-only), or takes it away. */
export async function setHostVerified(hostId: string, verified: boolean) {
  const host = await db.transaction(async (tx) => {
    const host = await lockCommunityHost(tx, hostId)
    if (host.verified !== verified) await tx.update(hosts).set({ verified }).where(eq(hosts.id, hostId))
    return { ...host, changed: host.verified !== verified }
  })
  if (host.changed) {
    const [settings] = await db.select({ open: appSettings.hostingOpen }).from(appSettings).limit(1)
    for (const owner of await hostTeam(host.id, ["owner"])) {
      await notify({
        userId: owner.id,
        kind: "host",
        title: verified ? `${host.name} is verified` : `${host.name} is no longer verified`,
        body: verified
          ? `Baseline verified ${host.name}. Its page shows the verified badge, and it can create tournaments any time.`
          : `Baseline took away ${host.name}'s verified badge.${
              settings?.open ? "" : " While hosting is invite-only, it can't create or publish new tournaments."
            }`,
        href: manageHostPath(host.handle),
        email: null,
      })
    }
  }
  return { name: host.name, changed: host.changed }
}

/**
 * Suspends a host: its team can't open the workspace, and Baseline runs its
 * tournaments. Everyone on the team hears why.
 */
export async function suspendHost(hostId: string, reason: string, now: Date) {
  const host = await db.transaction(async (tx) => {
    const host = await lockCommunityHost(tx, hostId)
    if (host.status === "suspended") throw new ActionError(`${host.name} is already suspended.`)
    await tx
      .update(hosts)
      .set({ status: "suspended", statusReason: reason, statusChangedAt: now })
      .where(eq(hosts.id, hostId))
    return host
  })
  for (const person of await hostTeam(host.id)) {
    await notify({
      userId: person.id,
      kind: "host",
      title: `${host.name} is suspended`,
      body: `Baseline suspended ${host.name}, so its team can't open the workspace for now. Why: ${reason}`,
      href: null,
      email: {
        to: person.email,
        subject: `${host.name} is suspended`,
        react: HostSuspendedEmail({ hostName: host.name, reason, appUrl: env.APP_URL }),
      },
    })
  }
  return { name: host.name }
}

/** Makes a paused or suspended host active again. Its strikes still count until they expire or are voided. */
export async function reinstateHost(hostId: string, now: Date) {
  const host = await db.transaction(async (tx) => {
    const host = await lockCommunityHost(tx, hostId)
    if (host.status === "active") throw new ActionError(`${host.name} is already active.`)
    await tx
      .update(hosts)
      .set({ status: "active", statusReason: null, statusChangedAt: now })
      .where(eq(hosts.id, hostId))
    return host
  })
  const path = manageHostPath(host.handle)
  for (const person of await hostTeam(host.id)) {
    await notify({
      userId: person.id,
      kind: "host",
      title: `${host.name} is active again`,
      body: `Baseline reinstated ${host.name}, so you can create and publish tournaments again.`,
      href: path,
      email: {
        to: person.email,
        subject: `${host.name} is active again`,
        react: HostReinstatedEmail({ hostName: host.name, url: `${env.APP_URL}${path}`, appUrl: env.APP_URL }),
      },
    })
  }
  return { name: host.name, was: host.status }
}

const MOVABLE = new Set(["draft", "published", "in_progress"])

/**
 * Moves a tournament that hasn't finished to another active host, which runs
 * it from then on. Finished ones stay with the host that ran them (they're its
 * track record), and ones with entry fees stay with Baseline, which players
 * pay.
 */
export async function moveTournament(tournamentId: string, toHostId: string) {
  const moved = await db.transaction(async (tx) => {
    const [t] = await tx
      .select({
        id: tournaments.id,
        name: tournaments.name,
        status: tournaments.status,
        hostId: tournaments.hostId,
        entryFeeCents: tournaments.entryFeeCents,
      })
      .from(tournaments)
      .where(eq(tournaments.id, tournamentId))
      .for("update")
      .limit(1)
    if (!t) throw new ActionError(NOT_FOUND)
    if (!MOVABLE.has(t.status)) throw new ActionError(`${t.name} is over, so it stays with the host that ran it.`)
    const hostFacts = { id: hosts.id, name: hosts.name, handle: hosts.handle, official: hosts.official }
    const [[from], [to]] = await Promise.all([
      tx.select(hostFacts).from(hosts).where(eq(hosts.id, t.hostId)).limit(1),
      tx
        .select({ ...hostFacts, status: hosts.status })
        .from(hosts)
        .where(eq(hosts.id, toHostId))
        .for("share")
        .limit(1),
    ])
    if (!to) throw new ActionError("Pick a host to move it to.", { hostId: ["Pick a host"] })
    if (to.id === from.id) {
      throw new ActionError(`${to.name} already runs ${t.name}.`, { hostId: ["Pick another host"] })
    }
    if (to.status !== "active") {
      throw new ActionError(`${to.name} is ${to.status}, so it can't take on tournaments.`, {
        hostId: [`${to.name} is ${to.status}`],
      })
    }
    if (!to.official && t.entryFeeCents > 0) {
      throw new ActionError("Tournaments with an entry fee stay with Baseline for now, since players pay Baseline.")
    }
    // Baseline never checks in to its own tournaments.
    await tx
      .update(tournaments)
      .set({ hostId: to.id, ...(to.official ? { checkInRequired: false } : {}) })
      .where(eq(tournaments.id, t.id))
    return { tournament: t, from, to }
  })

  const { tournament, from, to } = moved
  if (!to.official) {
    const path = manageTournamentPath(to.handle, tournament.id)
    for (const person of await hostRunners(to.id)) {
      await notify({
        userId: person.id,
        kind: "host",
        title: `${to.name} runs ${tournament.name} now`,
        body: `Baseline moved ${tournament.name} from ${from.name} to ${to.name}, so your team runs it from now on.`,
        href: path,
        email: {
          to: person.email,
          subject: `${to.name} runs ${tournament.name} now`,
          react: TournamentMovedEmail({
            hostName: to.name,
            tournamentName: tournament.name,
            fromHostName: from.name,
            url: `${env.APP_URL}${path}`,
            appUrl: env.APP_URL,
          }),
        },
      })
    }
  }
  if (!from.official) {
    for (const person of await hostRunners(from.id)) {
      await notify({
        userId: person.id,
        kind: "host",
        title: `${tournament.name} moved to ${to.name}`,
        body: `Baseline moved ${tournament.name} to ${to.name}, which runs it from now on.`,
        href: null,
        email: null,
      })
    }
  }
  return { name: tournament.name, host: { handle: to.handle, name: to.name } }
}
