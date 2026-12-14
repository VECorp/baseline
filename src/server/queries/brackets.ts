import "server-only"

import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm"
import { io } from "next/cache"

import { placeAmounts, roundLabel, type Score } from "@/engine"
import type { BracketEntryView, DivisionView, MatchView, RoundView } from "@/lib/brackets/view-model"
import type { PaymentMethod } from "@/lib/payments/manual"
import { db } from "@/lib/db"
import {
  bracketSlots,
  divisionEvents,
  divisions,
  engineFlags,
  entries,
  isCardProvider,
  entryMembers,
  matches,
  payments,
  payoutPlaces,
  payouts,
  placements,
  playerProfiles,
  registrations,
  tournaments,
  user,
} from "@/lib/db/schema"
import type { ManagedTournament } from "@/server/authz"
import { buildState } from "@/server/services/bracket-store"
import { payoutStructureFor } from "@/server/services/derived"
import { matchLabels } from "@/server/services/match-labels"
import { getLiveScoreboards } from "./live-scores"

/** The series score from sides[0]'s point of view. */
function orientScore(score: Score | null, flip: boolean): Score | null {
  return score && flip ? { ...score, a: score.b, b: score.a } : score
}

const RESULT_NOTES = { walkover: "Walkover", forfeit: "Forfeit", dq: "DQ", played: null } as const

/** A tournament's published brackets, ready to render. */
export async function getTournamentBrackets(tournamentId: string): Promise<DivisionView[]> {
  return loadBrackets(tournamentId, false)
}

/** Every bracket of a tournament, drafts too (they aren't public yet), for the people who run it. */
export async function getManagedBrackets(managed: ManagedTournament): Promise<DivisionView[]> {
  return loadBrackets(managed.id, true)
}

async function loadBrackets(tournamentId: string, includeDrafts: boolean): Promise<DivisionView[]> {
  await io()
  const divisionRows = await db
    .select()
    .from(divisions)
    .where(and(eq(divisions.tournamentId, tournamentId), includeDrafts ? undefined : ne(divisions.status, "draft")))
    .orderBy(asc(divisions.sortOrder))
  if (!divisionRows.length) return []
  const ids = divisionRows.map((d) => d.id)

  const [matchRows, slotRows, entryRows, memberRows, placementRows, payoutRows, liveByMatch] = await Promise.all([
    db
      .select()
      .from(matches)
      .where(inArray(matches.divisionId, ids))
      .orderBy(asc(matches.round), asc(matches.position)),
    db.select().from(bracketSlots).where(inArray(bracketSlots.divisionId, ids)),
    db.select().from(entries).where(inArray(entries.divisionId, ids)),
    db
      .select({
        entryId: entryMembers.entryId,
        userId: entryMembers.userId,
        fullName: playerProfiles.fullName,
        handle: playerProfiles.handle,
        photoUrl: playerProfiles.photoUrl,
      })
      .from(entryMembers)
      .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
      .where(eq(entryMembers.tournamentId, tournamentId)),
    db.select().from(placements).where(inArray(placements.divisionId, ids)),
    db
      .select({ entryId: payouts.entryId, amountCents: payouts.amountCents })
      .from(payouts)
      .where(and(inArray(payouts.divisionId, ids), ne(payouts.status, "void"))),
    getLiveScoreboards(tournamentId),
  ])
  const umpireIds = [...new Set(matchRows.map((m) => m.umpireId).filter((id): id is string => Boolean(id)))]
  const umpireRows = umpireIds.length
    ? await db
        .select({ id: playerProfiles.userId, name: playerProfiles.fullName })
        .from(playerProfiles)
        .where(inArray(playerProfiles.userId, umpireIds))
    : []

  return divisionRows.map((division) => {
    const dMatches = matchRows.filter((m) => m.divisionId === division.id)
    const dEntries = entryRows.filter((e) => e.divisionId === division.id)
    const state = buildState(
      division,
      dMatches,
      slotRows.filter((s) => s.divisionId === division.id),
      dEntries
    )
    const labelByKey: ReadonlyMap<string, string> = matchLabels(state)

    const entriesView: Record<string, BracketEntryView> = {}
    for (const e of dEntries) {
      entriesView[e.id] = {
        id: e.id,
        name: e.name,
        seed: e.seed,
        kind: e.kind,
        status: e.status,
        members: memberRows.filter((m) => m.entryId === e.id).map(({ entryId: _e, ...m }) => m),
        ...(includeDrafts ? { strength: e.strength } : {}),
      }
    }

    const toView = (m: (typeof dMatches)[number]): MatchView => {
      const placeholder = (side: typeof m.sideA) =>
        side.kind === "winner"
          ? `Winner of ${labelByKey.get(side.from) ?? "TBD"}`
          : side.kind === "loser"
            ? `Loser of ${labelByKey.get(side.from) ?? "TBD"}`
            : null
      const decided = m.status !== "pending"
      const sideView = (entryId: string | null, source: typeof m.sideA) => ({
        // While pending, an empty side is "not decided yet" rather than a bye.
        entryId: entryId ?? (decided || source.kind === "slot" ? null : undefined),
        placeholder: entryId ? null : placeholder(source),
        slot: source.kind === "slot" ? source.slot : null,
      })
      const flip = Boolean(m.resultParticipants && m.entryAId && m.resultParticipants[0] !== m.entryAId)
      const score = orientScore(m.score, flip)
      return {
        id: m.id,
        key: m.key,
        bracket: m.bracket,
        round: m.round,
        position: m.position,
        label: labelByKey.get(m.key) ?? m.key,
        status: m.status,
        sides: [sideView(m.entryAId, m.sideA), sideView(m.entryBId, m.sideB)],
        winnerEntryId: m.winnerEntryId,
        resultType: m.resultType,
        score,
        scoreText: score ? [String(score.a), String(score.b)] : null,
        resultNote: m.resultType ? RESULT_NOTES[m.resultType] : null,
        scheduledAt: m.scheduledAt?.toISOString() ?? null,
        court: m.court,
        live: liveFor(m),
        umpire: m.umpireId
          ? { id: m.umpireId, name: umpireRows.find((u) => u.id === m.umpireId)?.name ?? "Umpire" }
          : null,
      }
    }

    /** The live score, unless the result was changed by hand since (then the recorded result stands). */
    function liveFor(m: (typeof dMatches)[number]) {
      const live = liveByMatch.get(m.id)
      if (!live) return null
      if (m.status === "completed") {
        const liveWinner = live.winner === null ? null : live.winner === 0 ? m.entryAId : m.entryBId
        if (!live.finished || m.resultType !== "played" || liveWinner !== m.winnerEntryId) return null
      } else if (m.status !== "ready") return null
      return live
    }

    const roundsByNumber = new Map<number, MatchView[]>()
    for (const m of dMatches.filter((x) => x.bracket === "W")) {
      roundsByNumber.set(m.round, [...(roundsByNumber.get(m.round) ?? []), toView(m)])
    }
    const rounds: RoundView[] = [...roundsByNumber.entries()]
      .sort(([a], [b]) => a - b)
      .map(([round, list]) => ({
        round,
        label: roundLabel(state, "W", round),
        matches: list.sort((a, b) => a.position - b.position),
      }))
    const third = dMatches.find((m) => m.bracket === "P3")

    return {
      id: division.id,
      name: division.name,
      status: division.status,
      revision: division.revision,
      size: division.bracketSize,
      rounds,
      thirdPlace: third ? toView(third) : null,
      entries: entriesView,
      placements: placementRows
        .filter((p) => p.divisionId === division.id)
        .map((p) => ({
          entryId: p.entryId,
          placeFrom: p.placeFrom,
          placeTo: p.placeTo,
          prizeCents: payoutRows.find((x) => x.entryId === p.entryId)?.amountCents ?? 0,
        }))
        .sort((a, b) => a.placeFrom - b.placeFrom),
    }
  })
}

/** The signed-in player's entries in a tournament (to highlight their matches). */
export async function getUserEntryIds(tournamentId: string, userId: string) {
  await io()
  const rows = await db
    .select({ entryId: entryMembers.entryId })
    .from(entryMembers)
    .where(and(eq(entryMembers.tournamentId, tournamentId), eq(entryMembers.userId, userId)))
  return rows.map((r) => r.entryId)
}

export type RefundTarget = {
  registrationId: string
  name: string
  maxCents: number
  coveredByCaptain: boolean
  /** How the spot was paid, when it was by hand (cash, Zelle, Venmo, Cash App or PayPal). */
  byHand: PaymentMethod | null
}

export type AttentionItem = {
  id: string
  /** The engine flag's code, or null for an entry that simply isn't in the bracket. */
  code: string | null
  message: string
  flagIds: string[]
  /** An entry waiting in the unplaced pool (so it can be added to the bracket). */
  entry: {
    id: string
    name: string
    kind: "player" | "team"
    members: { fullName: string; photoUrl: string | null }[]
  } | null
  refund: RefundTarget | null
}

/**
 * Everything on the bracket page that needs an admin decision: open engine
 * flags and entries left out of the bracket, merged so each player shows up
 * once with the actions that resolve it (add to the bracket, refund, dismiss).
 */
export async function getBracketAttention(managed: ManagedTournament): Promise<AttentionItem[]> {
  await io()
  const tournamentId = managed.id
  const [flags, unplaced] = await Promise.all([
    db
      .select({
        id: engineFlags.id,
        code: engineFlags.code,
        message: engineFlags.message,
        entryId: engineFlags.entryId,
        registrationId: engineFlags.registrationId,
      })
      .from(engineFlags)
      .where(and(eq(engineFlags.tournamentId, tournamentId), isNull(engineFlags.resolvedAt)))
      .orderBy(asc(engineFlags.createdAt)),
    db
      .select({ id: entries.id, name: entries.name, kind: entries.kind })
      .from(entries)
      .where(and(eq(entries.tournamentId, tournamentId), isNull(entries.divisionId), eq(entries.status, "active")))
      .orderBy(asc(entries.name)),
  ])
  const members = unplaced.length
    ? await db
        .select({
          entryId: entryMembers.entryId,
          registrationId: entryMembers.registrationId,
          fullName: playerProfiles.fullName,
          photoUrl: playerProfiles.photoUrl,
        })
        .from(entryMembers)
        .innerJoin(playerProfiles, eq(playerProfiles.userId, entryMembers.userId))
        .where(
          inArray(
            entryMembers.entryId,
            unplaced.map((e) => e.id)
          )
        )
    : []
  const registrationIds = [
    ...new Set(
      [...members.map((m) => m.registrationId), ...flags.map((f) => f.registrationId)].filter((id): id is string =>
        Boolean(id)
      )
    ),
  ]
  const regs = registrationIds.length
    ? await db
        .select({
          id: registrations.id,
          userId: registrations.userId,
          source: registrations.source,
          amountCents: registrations.amountCents,
          refundedCents: registrations.refundedCents,
          payerUserId: payments.payerUserId,
          provider: payments.provider,
          method: payments.method,
          fullName: playerProfiles.fullName,
        })
        .from(registrations)
        .innerJoin(playerProfiles, eq(playerProfiles.userId, registrations.userId))
        .leftJoin(payments, eq(payments.id, registrations.paymentId))
        .where(and(inArray(registrations.id, registrationIds), eq(registrations.status, "confirmed")))
    : []
  const refundFor = (registrationId: string | null | undefined): RefundTarget | null => {
    const r = regs.find((x) => x.id === registrationId)
    if (!r || r.amountCents - r.refundedCents <= 0) return null
    return {
      registrationId: r.id,
      name: r.fullName,
      maxCents: r.amountCents - r.refundedCents,
      coveredByCaptain: Boolean(r.payerUserId && r.payerUserId !== r.userId),
      byHand: r.provider && !isCardProvider(r.provider) ? r.method : null,
    }
  }
  const entryView = (e: (typeof unplaced)[number]) => ({
    ...e,
    members: members.filter((m) => m.entryId === e.id).map(({ fullName, photoUrl }) => ({ fullName, photoUrl })),
  })
  // A player entry can be refunded from here; a team is refunded player by player on the Registrations tab.
  const entryRefund = (e: (typeof unplaced)[number]) =>
    e.kind === "player" ? refundFor(members.find((m) => m.entryId === e.id)?.registrationId) : null

  const items: AttentionItem[] = []
  const flaggedEntries = new Set<string>()
  for (const flag of flags) {
    const entry = flag.entryId ? unplaced.find((e) => e.id === flag.entryId) : undefined
    if (entry) flaggedEntries.add(entry.id)
    items.push({
      id: flag.id,
      code: flag.code,
      message: flag.message,
      flagIds: [flag.id],
      entry: entry ? entryView(entry) : null,
      refund: entry ? entryRefund(entry) : refundFor(flag.registrationId),
    })
  }
  for (const entry of unplaced) {
    if (flaggedEntries.has(entry.id)) continue
    items.push({
      id: entry.id,
      code: null,
      message: entry.name,
      flagIds: [],
      entry: entryView(entry),
      refund: entryRefund(entry),
    })
  }
  return items
}

/**
 * Confirmed players who aren't in the bracket because they were confirmed after
 * the bracket was drafted (e.g. a Zelle payment confirmed late, or a player
 * an admin added). Rebuilding the bracket brings them in.
 */
export async function listLateConfirmedPlayers(managed: ManagedTournament) {
  await io()
  const tournamentId = managed.id
  return db
    .select({ registrationId: registrations.id, fullName: playerProfiles.fullName })
    .from(registrations)
    .innerJoin(playerProfiles, eq(playerProfiles.userId, registrations.userId))
    .where(
      and(
        eq(registrations.tournamentId, tournamentId),
        eq(registrations.status, "confirmed"),
        sql`exists (select 1 from ${divisions} where ${divisions.tournamentId} = ${tournamentId})`,
        sql`not exists (select 1 from ${entryMembers} where ${entryMembers.registrationId} = ${registrations.id})`
      )
    )
    .orderBy(asc(registrations.confirmedAt))
}

/** Recent bracket edits, results and publishes, newest first. */
export async function listBracketActivity(managed: ManagedTournament, limit = 30) {
  await io()
  const tournamentId = managed.id
  return db
    .select({
      id: divisionEvents.id,
      summary: divisionEvents.summary,
      createdAt: divisionEvents.createdAt,
      actorName: user.name,
    })
    .from(divisionEvents)
    .leftJoin(user, eq(user.id, divisionEvents.actorId))
    .where(eq(divisionEvents.tournamentId, tournamentId))
    .orderBy(desc(divisionEvents.createdAt))
    .limit(limit)
}

export type DivisionMoney = { poolCents: number; liabilityCents: number }

/**
 * Per division: the fees its players paid (net of refunds) and what its
 * places would pay out, so admins see prize liability before publishing.
 */
export async function getDivisionMoney(managed: ManagedTournament): Promise<Record<string, DivisionMoney>> {
  await io()
  const tournamentId = managed.id
  const [t] = await db
    .select({ payoutKind: tournaments.payoutKind })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1)
  if (!t) return {}
  const [divisionRows, places, pools, sizes] = await Promise.all([
    db
      .select({ id: divisions.id, payoutOverride: divisions.payoutOverride })
      .from(divisions)
      .where(eq(divisions.tournamentId, tournamentId)),
    db.select().from(payoutPlaces).where(eq(payoutPlaces.tournamentId, tournamentId)).orderBy(asc(payoutPlaces.place)),
    db
      .select({
        divisionId: entries.divisionId,
        cents: sql<number>`coalesce(sum(${registrations.amountCents} - ${registrations.refundedCents}), 0)`.mapWith(
          Number
        ),
      })
      .from(entryMembers)
      .innerJoin(entries, eq(entries.id, entryMembers.entryId))
      .innerJoin(registrations, eq(registrations.id, entryMembers.registrationId))
      .where(and(eq(entries.tournamentId, tournamentId), eq(registrations.status, "confirmed")))
      .groupBy(entries.divisionId),
    db
      .select({ divisionId: entries.divisionId, n: count() })
      .from(entries)
      .where(eq(entries.tournamentId, tournamentId))
      .groupBy(entries.divisionId),
  ])
  const poolOf = new Map(pools.map((p) => [p.divisionId, p.cents]))
  const sizeOf = new Map(sizes.map((s) => [s.divisionId, s.n]))
  return Object.fromEntries(
    divisionRows.map((d) => {
      const poolCents = poolOf.get(d.id) ?? 0
      const perPlace = placeAmounts(payoutStructureFor(d.payoutOverride, t.payoutKind, places), poolCents)
      // Places beyond the number of entries can't be reached.
      const liabilityCents = perPlace.slice(0, sizeOf.get(d.id) ?? 0).reduce((sum, c) => sum + c, 0)
      return [d.id, { poolCents, liabilityCents }]
    })
  )
}
