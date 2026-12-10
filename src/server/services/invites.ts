import "server-only"

import { and, count, eq, gt, isNotNull, sql } from "drizzle-orm"

import { TournamentInviteEmail } from "@/emails/host-emails"
import { db } from "@/lib/db"
import { hostInvites, hosts, playerProfiles, registrations, tournaments, user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { formatDateTime, formatMoney } from "@/lib/format"
import { DAILY_INVITE_CAP } from "@/lib/hosts/input"
import { formatLabel } from "@/lib/tournaments/labels"
import { registrationState } from "@/lib/tournaments/registration-state"
import { ActionError, NOT_FOUND } from "@/server/errors"
import { getAppTimezone } from "@/server/queries/settings"
import { notify } from "./notify"
import { activeRegistration, getOccupancy } from "./tournaments"

const DAY_MS = 24 * 60 * 60 * 1000

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

/**
 * A host invites a player (by handle) to sign up for one of its tournaments:
 * the player is emailed a link and registers themselves. Each player is
 * invited once per tournament, and a host sends at most DAILY_INVITE_CAP a day.
 */
export async function invitePlayer(tournamentId: string, handle: string, sentBy: string, now: Date) {
  const invite = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1)
    if (!t) throw new ActionError(NOT_FOUND)
    // One host's invites count against one cap: lock the host so two at once can't both squeeze under it.
    const [host] = await tx
      .select({ id: hosts.id, name: hosts.name })
      .from(hosts)
      .where(eq(hosts.id, t.hostId))
      .for("update")
      .limit(1)
    if (!host) throw new ActionError(NOT_FOUND)
    const state = registrationState(
      { ...t, teamSize: t.rules.teamSize },
      await getOccupancy(tx, tournamentId, now),
      now
    )
    if (state.kind !== "open") {
      throw new ActionError(
        state.kind === "draft"
          ? "Publish the tournament first, so invited players can sign up."
          : state.kind === "full"
            ? "The tournament is full."
            : "Registration has closed."
      )
    }

    const [person] = await tx
      .select({ userId: user.id, email: user.email, name: playerProfiles.fullName, banned: user.banned })
      .from(playerProfiles)
      .innerJoin(user, eq(user.id, playerProfiles.userId))
      .where(
        and(
          eq(sql`lower(${playerProfiles.handle})`, handle.trim().replace(/^@/, "").toLowerCase()),
          isNotNull(playerProfiles.completedAt)
        )
      )
      .limit(1)
    if (!person || person.banned) throw new ActionError("We couldn't find a player with that handle.")
    const [registered] = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.tournamentId, tournamentId),
          eq(registrations.userId, person.userId),
          activeRegistration(now)
        )
      )
      .limit(1)
    if (registered) throw new ActionError(`${person.name} is already registered.`)

    const [sent] = await tx
      .select({ n: count() })
      .from(hostInvites)
      .where(and(eq(hostInvites.hostId, host.id), gt(hostInvites.createdAt, new Date(now.getTime() - DAY_MS))))
    if (sent.n >= DAILY_INVITE_CAP) {
      throw new ActionError(
        `${host.name} sent ${DAILY_INVITE_CAP} invites in the last 24 hours, the most a host can. Try again tomorrow.`
      )
    }
    const [created] = await tx
      .insert(hostInvites)
      .values({ hostId: host.id, tournamentId, invitedUserId: person.userId, sentBy, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: hostInvites.id })
    if (!created) throw new ActionError(`${person.name} is already invited.`)
    return { t, host, person }
  })

  const { t, host, person } = invite
  const timezone = await getAppTimezone()
  const path = `/tournaments/${t.slug}/register`
  await notify({
    userId: person.userId,
    kind: "invite",
    title: `You're invited: ${t.name}`,
    body: `${host.name} invited you to play in ${t.name}, ${formatDateTime(t.startsAt, timezone)}.`,
    href: path,
    email: {
      to: person.email,
      subject: `${host.name} invited you to ${t.name}`,
      react: TournamentInviteEmail({
        name: firstName(person.name),
        hostName: host.name,
        tournament: {
          name: t.name,
          when: formatDateTime(t.startsAt, timezone),
          event: `${t.rules.gameName} · ${formatLabel(t.rules)}`,
          entry: t.entryFeeCents ? `${formatMoney(t.entryFeeCents)} per player` : "Free",
        },
        url: `${env.APP_URL}${path}`,
        appUrl: env.APP_URL,
      }),
    },
  })
  return { name: person.name }
}
