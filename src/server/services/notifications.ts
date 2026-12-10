import "server-only"

import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm"

import { BracketPublishedEmail, BracketsDraftedEmail, OpponentChangedEmail } from "@/emails/bracket-emails"
import { db } from "@/lib/db"
import {
  divisions,
  entries,
  entryMembers,
  hostMembers,
  hosts,
  matches,
  playerProfiles,
  tournaments,
  user,
} from "@/lib/db/schema"
import { env } from "@/lib/env"
import { formatDateTime, pluralize } from "@/lib/format"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { getAppTimezone } from "@/server/queries/settings"
import { loadBracketState } from "./bracket-store"
import type { GenerationSummary } from "./brackets"
import { matchLabels } from "./match-labels"
import { activeAdmins, notify } from "./notify"
import type { MatchKey } from "@/engine"
import type { HostRoleName } from "@/lib/hosts/input"

async function divisionContext(divisionId: string) {
  const [row] = await db
    .select({ tournamentName: tournaments.name, slug: tournaments.slug })
    .from(divisions)
    .innerJoin(tournaments, eq(tournaments.id, divisions.tournamentId))
    .where(eq(divisions.id, divisionId))
    .limit(1)
  if (!row) return null
  const [{ division, state }, matchRows, entryRows, people] = await Promise.all([
    loadBracketState(db, divisionId),
    db.select().from(matches).where(eq(matches.divisionId, divisionId)),
    db.select().from(entries).where(eq(entries.divisionId, divisionId)),
    db
      .select({
        entryId: entryMembers.entryId,
        userId: user.id,
        email: user.email,
        name: playerProfiles.fullName,
      })
      .from(entryMembers)
      .innerJoin(entries, eq(entries.id, entryMembers.entryId))
      .innerJoin(user, eq(user.id, entryMembers.userId))
      .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
      .where(eq(entries.divisionId, divisionId)),
  ])
  return {
    ...row,
    division,
    matchRows,
    entryRows,
    people,
    labels: matchLabels(state),
    path: `/tournaments/${row.slug}/bracket`,
    url: `${env.APP_URL}/tournaments/${row.slug}/bracket`,
  }
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

/** Emails every player in a newly published bracket with their first match. */
export async function notifyBracketPublished(divisionId: string) {
  const ctx = await divisionContext(divisionId)
  if (!ctx) return
  const timezone = await getAppTimezone()
  const nameOf = new Map(ctx.entryRows.map((e) => [e.id, e.name]))
  const multipleDivisions =
    (await db.select({ id: divisions.id }).from(divisions).where(eq(divisions.tournamentId, ctx.division.tournamentId)))
      .length > 1
  for (const person of ctx.people) {
    // Their earliest match with them in it.
    const mine = ctx.matchRows
      .filter((m) => m.entryAId === person.entryId || m.entryBId === person.entryId)
      .sort((a, b) => a.round - b.round)
    const first = mine.find((m) => m.status !== "bye") ?? null
    const opponentId = first ? (first.entryAId === person.entryId ? first.entryBId : first.entryAId) : null
    const firstMatch = first
      ? {
          opponent: opponentId ? (nameOf.get(opponentId) ?? null) : null,
          label: ctx.labels.get(first.key as MatchKey) ?? first.key,
          when: first.scheduledAt ? formatDateTime(first.scheduledAt, timezone) : null,
          court: first.court,
        }
      : null
    await notify({
      userId: person.userId,
      kind: "bracket",
      title: `The ${ctx.tournamentName} bracket is posted`,
      body: firstMatch
        ? `Your first match: ${firstMatch.label}${firstMatch.opponent ? ` against ${firstMatch.opponent}` : ""}${firstMatch.when ? `, ${firstMatch.when}` : ""}${firstMatch.court ? ` in ${firstMatch.court}` : ""}.`
        : "You have a bye in the first round.",
      href: ctx.path,
      email: {
        to: person.email,
        subject: `The ${ctx.tournamentName} bracket is posted`,
        react: BracketPublishedEmail({
          name: firstName(person.name),
          tournamentName: ctx.tournamentName,
          divisionName: multipleDivisions ? ctx.division.name : null,
          firstMatch,
          url: ctx.url,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
}

/** After an edit to a published bracket, tells players whose opponent changed. */
export async function notifyOpponentChanges(divisionId: string, changed: MatchKey[]) {
  const ctx = await divisionContext(divisionId)
  if (!ctx || !changed.length) return
  const nameOf = new Map(ctx.entryRows.map((e) => [e.id, e.name]))
  const changedMatches = ctx.matchRows.filter((m) => changed.includes(m.key as MatchKey) && !m.resultWinnerEntryId)
  const notified = new Set<string>()
  for (const m of changedMatches) {
    for (const [mine, theirs] of [
      [m.entryAId, m.entryBId],
      [m.entryBId, m.entryAId],
    ] as const) {
      if (!mine) continue
      for (const person of ctx.people.filter((p) => p.entryId === mine && !notified.has(p.email))) {
        notified.add(person.email)
        const matchLabel = ctx.labels.get(m.key as MatchKey) ?? m.key
        const opponent = theirs ? (nameOf.get(theirs) ?? null) : null
        await notify({
          userId: person.userId,
          kind: "bracket",
          title: `Bracket update: ${ctx.tournamentName}`,
          body: opponent
            ? `Your opponent in ${matchLabel} is now ${opponent}.`
            : `Your opponent in ${matchLabel} changed. They'll be set once the match before it is played.`,
          href: ctx.path,
          email: {
            to: person.email,
            subject: `Bracket update: ${ctx.tournamentName}`,
            react: OpponentChangedEmail({
              name: firstName(person.name),
              tournamentName: ctx.tournamentName,
              matchLabel,
              opponent,
              url: ctx.url,
              appUrl: env.APP_URL,
            }),
          },
        })
      }
    }
  }
}

/**
 * People who run a host's tournaments: its owners and co-hosts, or Baseline's
 * admins for its own (official) host.
 */
export async function hostRunners(hostId: string) {
  const [host] = await db.select({ official: hosts.official }).from(hosts).where(eq(hosts.id, hostId)).limit(1)
  if (!host) return []
  if (host.official) return activeAdmins()
  return db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(hostMembers)
    .innerJoin(user, eq(user.id, hostMembers.userId))
    .where(
      and(
        eq(hostMembers.hostId, hostId),
        inArray(hostMembers.role, ["owner", "cohost"]),
        isNotNull(hostMembers.acceptedAt),
        or(isNull(user.banned), eq(user.banned, false))
      )
    )
}

/** A community host's team members who accepted (`roles` narrows it), for news about the host itself. */
export async function hostTeam(hostId: string, roles: readonly HostRoleName[] = ["owner", "cohost", "scorekeeper"]) {
  return db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(hostMembers)
    .innerJoin(user, eq(user.id, hostMembers.userId))
    .where(
      and(
        eq(hostMembers.hostId, hostId),
        inArray(hostMembers.role, [...roles]),
        isNotNull(hostMembers.acceptedAt),
        or(isNull(user.banned), eq(user.banned, false))
      )
    )
}

/** Tells the people who run the tournament that its bracket was drafted automatically and awaits review. */
export async function notifyHostBracketsDrafted(tournamentId: string, summary: GenerationSummary) {
  const [t] = await db
    .select({ name: tournaments.name, hostId: hosts.id, handle: hosts.handle })
    .from(tournaments)
    .innerJoin(hosts, eq(hosts.id, tournaments.hostId))
    .where(eq(tournaments.id, tournamentId))
    .limit(1)
  if (!t) return
  const path = manageTournamentPath(t.handle, tournamentId, "bracket")
  for (const person of await hostRunners(t.hostId)) {
    await notify({
      userId: person.id,
      kind: "host",
      title: `Review the ${t.name} bracket`,
      body: `Registration closed: ${summary.divisions ? `the bracket is drafted from ${pluralize(summary.entries, "entry", "entries")}` : "there weren't enough players for a bracket"}${summary.flags ? `, ${pluralize(summary.flags, "thing")} to check` : ""}.`,
      href: path,
      email: {
        to: person.email,
        subject: `Review the ${t.name} bracket`,
        react: BracketsDraftedEmail({
          tournamentName: t.name,
          drafted: summary.divisions > 0,
          entries: summary.entries,
          flags: summary.flags,
          url: `${env.APP_URL}${path}`,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
}
