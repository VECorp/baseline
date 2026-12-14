// Demo tournaments for local development, created through the real services
// (registration, bracket generation, publishing, results) so brackets,
// placements, payouts, stats and ratings are all consistent. Every one is a
// tennis tournament played at local courts. Dates are relative to today:
// some finished, one live, one drafted, a few open.
import { randomUUID } from "node:crypto"

import { and, asc, eq, inArray, isNotNull, isNull, like } from "drizzle-orm"

import { ADMIN_ROLES } from "@/lib/roles"
import { resolve, type MatchKey, type Score } from "@/engine"
import { db, type Executor } from "@/lib/db"
import {
  appSettings,
  divisions,
  entries,
  entryMembers,
  hostMembers,
  hosts,
  payments,
  payouts,
  playerGames,
  playerProfiles,
  registrations,
  gameFormats,
  gameModes,
  tournaments,
  user,
} from "@/lib/db/schema"
import { utcToLocalInput } from "@/lib/time"
import { ensureBaseline } from "@/server/services/baseline"
import { publishDivision } from "@/server/services/bracket-admin"
import { loadBracketState } from "@/server/services/bracket-store"
import { generateBrackets } from "@/server/services/brackets"
import { refundRegistration } from "@/server/services/payments"
import { profileSnapshotFor } from "@/server/services/registration"
import { saveMatchResult } from "@/server/services/results"
import { createTournament } from "@/server/services/tournaments"
import { DEMO_DOMAIN } from "./seed-demo"

type Stage =
  /** Every match played; payouts marked paid when `paid`. */
  | { kind: "completed"; paid: boolean }
  /** Brackets live, the first `played` matches of each bracket decided. */
  | { kind: "live"; played: number }
  /** Registration closed and brackets drafted, waiting for the admin to publish. */
  | { kind: "drafted" }
  /** Still taking sign-ups. */
  | { kind: "open" }

type DemoTournament = {
  name: string
  format: string
  mode: string
  /** Start, relative to today (local time zone); a live tournament ignores `time`. */
  day: number
  time: string
  /** Registration closes this many days before the start. */
  closesBefore: number
  /** Where to play: the courts and when to check in. */
  join: string
  /** Run by this demo host (scripts/seed-demo-hosts.ts) rather than Baseline; its events are free. */
  host?: string
  description: string
  fee: number
  /** Prizes beyond money. */
  prizeNote?: string
  payoutKind: "fixed" | "percent"
  payoutPlaces: number[]
  thirdPlaceMatch: boolean
  maxEntries: number
  players: number
  stage: Stage
  /** In the home page's featured carousel, as an admin picked it. */
  featured?: boolean
}

const baselineJoin = (courts: string) =>
  `${courts}. Check in with the organizer 15 minutes before the start; bring two cans of balls.`
const HOST_JOIN =
  "Late Night Tennis at the Riverside Park lit courts 3 and 4. Be there 10 minutes before the start; we play under the lights."

const DEMO_TOURNAMENTS: DemoTournament[] = [
  {
    name: "Spring Hard Court Open",
    format: "Singles",
    mode: "Hard",
    day: -70,
    time: "09:00",
    closesBefore: 1,
    join: baselineJoin("Central Park Tennis Center, courts 1 to 4"),
    description: "The league's opening singles event on hard courts. Best of three sets.",
    fee: 10,
    payoutKind: "percent",
    payoutPlaces: [50, 30, 20],
    thirdPlaceMatch: false,
    maxEntries: 16,
    players: 12,
    stage: { kind: "completed", paid: true },
  },
  {
    name: "Clay Doubles Classic",
    format: "Doubles",
    mode: "Clay",
    day: -49,
    time: "10:00",
    closesBefore: 2,
    join: baselineJoin("Riverside Clay Club, courts 5 to 8"),
    description: "Doubles on clay, best of three sets. Bring your partner or sign up solo and we'll pair you up.",
    fee: 10,
    payoutKind: "percent",
    payoutPlaces: [60, 40],
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 14,
    stage: { kind: "completed", paid: true },
  },
  {
    name: "Grass Court Invitational",
    format: "Singles",
    mode: "Grass",
    day: -28,
    time: "13:00",
    closesBefore: 3,
    join: baselineJoin("Meadowbrook Lawn Tennis Club, centre court"),
    description: "Fast, low-bouncing singles on grass. Best of three sets, third place playoff included.",
    fee: 15,
    payoutKind: "fixed",
    payoutPlaces: [250, 100, 50],
    thirdPlaceMatch: true,
    maxEntries: 8,
    players: 8,
    stage: { kind: "completed", paid: false },
  },
  {
    name: "Summer Doubles Shootout",
    format: "Doubles",
    mode: "Hard",
    day: -14,
    time: "17:00",
    closesBefore: 2,
    join: baselineJoin("Central Park Tennis Center, courts 1 to 4"),
    description: "Evening doubles on hard courts, best of three sets. Sign up solo and we'll pair you up.",
    fee: 10,
    payoutKind: "fixed",
    payoutPlaces: [90, 45],
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 12,
    stage: { kind: "completed", paid: false },
  },
  {
    name: "Thursday Night Ladder",
    format: "Singles",
    mode: "Hard",
    day: 0,
    time: "",
    closesBefore: 1,
    join: baselineJoin("Central Park Tennis Center, courts 1 to 4"),
    description: "Weekly singles night under the lights, best of three sets.",
    fee: 10,
    payoutKind: "percent",
    payoutPlaces: [60, 30, 10],
    thirdPlaceMatch: true,
    maxEntries: 16,
    players: 11,
    stage: { kind: "live", played: 4 },
  },
  {
    name: "City Singles Championship",
    format: "Singles",
    mode: "Clay",
    day: 2,
    time: "09:00",
    closesBefore: 3,
    join: baselineJoin("Riverside Clay Club, courts 5 to 8"),
    description: "The big singles event: up to 32 players, best of three sets, final best of five.",
    fee: 15,
    payoutKind: "fixed",
    payoutPlaces: [150, 75],
    thirdPlaceMatch: false,
    maxEntries: 32,
    players: 26,
    stage: { kind: "drafted" },
  },
  {
    name: "Weekend Doubles Open",
    format: "Doubles",
    mode: "Hard",
    day: 6,
    time: "10:00",
    closesBefore: 1,
    join: baselineJoin("Central Park Tennis Center, courts 1 to 4"),
    description: "Doubles on hard courts, one set until the final. Bring your partner or sign up solo.",
    fee: 10,
    payoutKind: "percent",
    payoutPlaces: [60, 30],
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 9,
    stage: { kind: "open" },
  },
  {
    name: "Wimbledon Week Grass Cup",
    format: "Singles",
    mode: "Grass",
    day: 13,
    time: "13:00",
    closesBefore: 2,
    join: baselineJoin("Meadowbrook Lawn Tennis Club, centre court"),
    description: "Singles on grass, best of three sets. Strawberries are not included.",
    fee: 15,
    payoutKind: "fixed",
    payoutPlaces: [250, 100],
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 9,
    stage: { kind: "open" },
    featured: true,
  },
  {
    name: "Clay Season Doubles Cup",
    format: "Doubles",
    mode: "Clay",
    day: 9,
    time: "10:00",
    closesBefore: 2,
    join: baselineJoin("Riverside Clay Club, courts 5 to 8"),
    description: "Doubles on clay, best of three sets. Bring a partner or sign up solo.",
    fee: 10,
    payoutKind: "fixed",
    payoutPlaces: [90, 45],
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 7,
    stage: { kind: "open" },
    featured: true,
  },
  {
    name: "Late Night Doubles",
    host: "late-night-tennis",
    format: "Doubles",
    mode: "Hard",
    day: -40,
    time: "20:00",
    closesBefore: 1,
    join: HOST_JOIN,
    description: "Doubles under the lights, best of three sets. Free to enter: Late Night Tennis covers the prizes.",
    fee: 0,
    payoutKind: "fixed",
    payoutPlaces: [60, 30],
    prizeNote: "A can of new balls for each winner",
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 12,
    stage: { kind: "completed", paid: true },
  },
  {
    name: "Late Night Singles",
    host: "late-night-tennis",
    format: "Singles",
    mode: "Hard",
    day: 4,
    time: "20:00",
    closesBefore: 1,
    join: HOST_JOIN,
    description: "Singles under the lights, best of three sets.",
    fee: 0,
    payoutKind: "fixed",
    payoutPlaces: [25],
    prizeNote: "A $25 sports shop gift card for the winner",
    thirdPlaceMatch: false,
    maxEntries: 16,
    players: 9,
    stage: { kind: "open" },
  },
  {
    name: "Late Night Doubles Social",
    host: "late-night-tennis",
    format: "Doubles",
    mode: "Hard",
    day: 8,
    time: "19:30",
    closesBefore: 2,
    join: HOST_JOIN,
    description: "A relaxed doubles social, one set per match. Bring a partner or sign up solo and we'll pair you up.",
    fee: 0,
    payoutKind: "fixed",
    payoutPlaces: [],
    prizeNote: "Bragging rights and a spot in next month's league",
    thirdPlaceMatch: false,
    maxEntries: 8,
    players: 10,
    stage: { kind: "open" },
  },
]

const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

/** Deterministic PRNG so the demo plays out the same way every time. */
function rng(seed: number) {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(list: readonly T[], rand: () => number) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function hash(text: string) {
  let h = 2166136261
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619)
  return h >>> 0
}

/** "YYYY-MM-DDTHH:mm" in the app time zone, `days` from today at `time`. */
function localAt(now: Date, days: number, time: string, timeZone: string) {
  return `${utcToLocalInput(new Date(now.getTime() + days * DAY_MS), timeZone).slice(0, 10)}T${time}`
}

/** A believable best-of-three for the winner (`winner` is 0 or 1, oriented to the match sides). */
function makeScore(winner: 0 | 1, rand: () => number): Score {
  const lost = rand() < 0.4 ? 1 : 0
  return winner === 0 ? { mode: "series", a: 2, b: lost } : { mode: "series", a: lost, b: 2 }
}

/** Approved demo players with their tennis details. */
async function demoPlayers() {
  return db
    .select({ userId: user.id })
    .from(user)
    .innerJoin(playerGames, eq(playerGames.userId, user.id))
    .innerJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(and(like(user.email, `%@${DEMO_DOMAIN}`), isNotNull(playerProfiles.approvedAt)))
    .orderBy(asc(user.email))
}

/** A confirmed registration at `at`, paid through the mock provider if it costs anything. */
async function registerPlayer(tx: Executor, t: { id: string; feeCents: number }, userId: string, at: Date) {
  const snapshot = await profileSnapshotFor(tx, userId)
  // Free tournaments take no payment.
  const [payment] = !t.feeCents
    ? [null]
    : await tx
        .insert(payments)
        .values({
          tournamentId: t.id,
          payerUserId: userId,
          provider: "mock",
          providerSessionId: `demo_cs_${randomUUID()}`,
          providerPaymentId: `demo_pi_${randomUUID()}`,
          purpose: { kind: "solo" },
          seats: 1,
          unitAmountCents: t.feeCents,
          amountCents: t.feeCents,
          status: "succeeded",
          succeededAt: at,
          createdAt: at,
          updatedAt: at,
        })
        .returning({ id: payments.id })
  await tx.insert(registrations).values({
    tournamentId: t.id,
    userId,
    status: "confirmed",
    mode: "solo",
    source: "online",
    paymentId: payment?.id ?? null,
    amountCents: t.feeCents,
    profileSnapshot: snapshot,
    confirmedAt: at,
    createdAt: at,
    updatedAt: at,
  })
}

/** Plays out a division's ready matches in bracket order, stronger entries winning more often. */
async function playMatches(divisionId: string, limit: number, start: Date, actorId: string | null, rand: () => number) {
  const strength = new Map(
    (
      await db
        .select({ id: entries.id, strength: entries.strength })
        .from(entries)
        .where(eq(entries.divisionId, divisionId))
    ).map((e) => [e.id, e.strength ?? 0])
  )
  const values = [...strength.values()]
  const spread = Math.max(Math.max(...values) - Math.min(...values), 1e-6)
  let clock = start.getTime()
  for (let played = 0; played < limit; played++) {
    const { division, state } = await loadBracketState(db, divisionId)
    const next = resolve(state)
      .matches.filter((m) => m.status === "ready")
      .sort((a, b) => a.round - b.round || a.position - b.position)[0]
    if (!next) return
    const [a, b] = next.sides as [string, string]
    const pA = 1 / (1 + Math.exp(-((strength.get(a)! - strength.get(b)!) / (spread / 4))))
    const winner: 0 | 1 = rand() < pA ? 0 : 1
    const forfeit = rand() < 0.04
    await saveMatchResult({
      tournamentId: division.tournamentId,
      divisionId,
      matchKey: next.key as MatchKey,
      input: {
        winner: next.sides[winner]!,
        type: forfeit ? "forfeit" : "played",
        score: forfeit ? undefined : makeScore(winner, rand),
      },
      expectedRevision: division.revision,
      confirmInvalidate: [],
      actorId,
      now: new Date(clock),
    })
    // A best of three takes about an hour and a half.
    clock += 90 * MINUTE_MS
  }
}

export async function seedDemoTournaments() {
  const [settings] = await db.select({ timeZone: appSettings.timezone }).from(appSettings).limit(1)
  const timeZone = settings?.timeZone ?? "America/New_York"
  const [admin] = await db
    .select({ id: user.id })
    .from(user)
    .where(inArray(user.role, ADMIN_ROLES))
    .orderBy(asc(user.createdAt))
    .limit(1)
  const actorId = admin?.id ?? null
  const { gameId } = await ensureBaseline()
  const now = new Date()
  let created = 0

  for (const demo of DEMO_TOURNAMENTS) {
    const [exists] = await db
      .select({ id: tournaments.id })
      .from(tournaments)
      .where(eq(tournaments.name, demo.name))
      .limit(1)
    if (exists) continue
    const [format] = await db
      .select()
      .from(gameFormats)
      .where(and(eq(gameFormats.gameId, gameId), eq(gameFormats.name, demo.format)))
      .limit(1)
    const [mode] = await db
      .select({ id: gameModes.id })
      .from(gameModes)
      .where(and(eq(gameModes.gameId, gameId), eq(gameModes.name, demo.mode)))
      .limit(1)
    // An admin renamed or removed it under Admin > Game.
    if (!format || !mode) continue
    const rand = rng(hash(demo.name))
    // A host's own events are created and run by its owner.
    const [host] = demo.host
      ? await db
          .select({ id: hosts.id, ownerId: hostMembers.userId })
          .from(hosts)
          .innerJoin(hostMembers, and(eq(hostMembers.hostId, hosts.id), eq(hostMembers.role, "owner")))
          .where(eq(hosts.handle, demo.host))
          .limit(1)
      : []
    if (demo.host && !host) continue
    const runBy = host?.ownerId ?? actorId

    // A live tournament started a couple of hours ago, so its results aren't in the future.
    const startsAt =
      demo.stage.kind === "live"
        ? utcToLocalInput(
            new Date(Math.floor((now.getTime() - 150 * MINUTE_MS) / (15 * MINUTE_MS)) * 15 * MINUTE_MS),
            timeZone
          )
        : localAt(now, demo.day, demo.time, timeZone)
    const registrationDeadline = localAt(now, demo.day - demo.closesBefore, "23:00", timeZone)
    const t = await db.transaction(async (tx) => {
      const row = await createTournament(
        tx,
        {
          name: demo.name,
          formatId: format.id,
          modeId: mode.id,
          description: demo.description,
          startsAt,
          registrationDeadline,
          venueDetails: demo.join,
          streamUrl: null,
          maxEntries: demo.maxEntries,
          entryFee: demo.fee,
          payoutKind: demo.payoutKind,
          // Baseline's rule caps each winner at 50x the entry fee.
          prizeCapMultiple: demo.payoutKind === "percent" ? 50 : null,
          prizeNote: demo.prizeNote ?? null,
          payoutPlaces: demo.payoutPlaces.map((value) => ({ value })),
          thirdPlaceMatch: demo.thirdPlaceMatch,
          drawMode: "tiered",
          tier: "open",
          scoring: "bo3_mtb",
        },
        runBy,
        timeZone,
        { hostId: host?.id }
      )
      const [full] = await tx.select().from(tournaments).where(eq(tournaments.id, row.id))
      // Announced a month before it starts; sign-ups trickle in until the deadline.
      const announcedAt = new Date(full.startsAt.getTime() - 30 * DAY_MS)
      await tx
        .update(tournaments)
        .set({
          status: "published",
          publishedAt: announcedAt,
          createdAt: announcedAt,
          featuredAt: demo.featured ? new Date(announcedAt.getTime() + DAY_MS) : null,
        })
        .where(eq(tournaments.id, row.id))

      const pool = await demoPlayers()
      const chosen = shuffle(pool, rand).slice(0, Math.min(demo.players, demo.maxEntries * format.teamSize))
      const signUpUntil = Math.min(full.registrationDeadline.getTime(), now.getTime()) - 60 * MINUTE_MS
      const times = chosen
        .map(() => announcedAt.getTime() + rand() * (signUpUntil - announcedAt.getTime()))
        .sort((a, b) => a - b)
      for (const [i, player] of chosen.entries()) {
        await registerPlayer(tx, { id: full.id, feeCents: full.entryFeeCents }, player.userId, new Date(times[i]))
      }
      return full
    })

    if (demo.stage.kind !== "open") {
      const generatedAt = new Date(Math.min(t.registrationDeadline.getTime() + 5 * MINUTE_MS, now.getTime()))
      await generateBrackets(t.id, { actorId: null, auto: true }, generatedAt)
    }
    if (demo.stage.kind === "completed" || demo.stage.kind === "live") {
      const limit = demo.stage.kind === "completed" ? Number.POSITIVE_INFINITY : demo.stage.played
      const brackets = await db
        .select({ id: divisions.id })
        .from(divisions)
        .where(eq(divisions.tournamentId, t.id))
        .orderBy(asc(divisions.sortOrder))
      for (const division of brackets) {
        await publishDivision(
          t.id,
          division.id,
          runBy,
          new Date(Math.min(t.startsAt.getTime() - 60 * MINUTE_MS, now.getTime()))
        )
        await playMatches(division.id, limit, t.startsAt, runBy, rand)
      }
    }
    if (demo.stage.kind === "completed") {
      // Like an admin would: refund anyone the generator couldn't place (e.g. no fair opponent).
      const unplaced = await db
        .select({ registrationId: entryMembers.registrationId })
        .from(entries)
        .innerJoin(entryMembers, eq(entryMembers.entryId, entries.id))
        .where(and(eq(entries.tournamentId, t.id), isNull(entries.divisionId)))
      for (const { registrationId } of unplaced) {
        if (registrationId)
          await refundRegistration(t.id, registrationId, {
            reason: "We couldn't fit you into a team for this event.",
            actorId,
            notify: false,
          })
      }
    }
    if (demo.stage.kind === "completed" && demo.stage.paid) {
      const paidAt = new Date(t.startsAt.getTime() + 3 * 60 * MINUTE_MS)
      await db
        .update(payouts)
        .set({ status: "paid", paidAt, paidBy: runBy, note: "Sent by PayPal" })
        .where(and(eq(payouts.tournamentId, t.id), eq(payouts.status, "owed")))
    }
    created++
    console.log(`  + ${demo.name} (${demo.stage.kind})`)
  }
  console.log(`+ ${created} demo tournaments`)
}
