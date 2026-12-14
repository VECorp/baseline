import "server-only"

import { and, count, eq, inArray, isNotNull, ne, sql } from "drizzle-orm"

import { db, type Executor } from "@/lib/db"
import {
  payments,
  playerProfiles,
  playerGames,
  registrations,
  skillLevels,
  teams,
  tournaments,
  waitlistEntries,
  type PaymentPurpose,
  type ProfileSnapshot,
} from "@/lib/db/schema"
import { env } from "@/lib/env"
import { ageOn } from "@/lib/players/profile-input"
import { randomSuffix } from "@/lib/slug"
import { formatLabel } from "@/lib/tournaments/labels"
import { canFit } from "@/lib/tournaments/registration-state"
import { canEnterTier, formatRating, tierByKey, tierRange, type TierKey } from "@/lib/rating/tiers"
import { ActionError } from "@/server/errors"
import { ratingFor } from "./ratings"
import { manualHoldUntil, manualMethodsOf, newPaymentReference } from "@/lib/payments/manual"
import { loadPaymentOptions } from "@/server/payments/options"
import { getPaymentProvider } from "@/server/payments/provider"
import { activeRegistration, getOccupancy } from "./tournaments"

/** How long a seat is held while someone pays: a 30-minute checkout plus a minute of slack for clock skew. */
export const HOLD_MINUTES = 31

export type RegistrationRequest =
  | { kind: "solo" }
  | { kind: "team_captain"; teamName: string; acceptSoloFill: boolean; coverTeam: boolean }
  | { kind: "team_join"; inviteCode: string }

export type RegistrationOutcome =
  | { status: "confirmed"; registrationId: string }
  | { status: "checkout"; paymentId: string; checkoutUrl: string }
  /**
   * The spot is held while the player sends the fee by Zelle, Venmo, Cash App or PayPal; an admin
   * confirms it arrived. `resumed`: they'd already reserved it.
   */
  | { status: "reserved"; paymentId: string; resumed: boolean }

export type RegistrationOptions = {
  /**
   * How a paid entry is paid: by card through the checkout, or by Zelle, Venmo, Cash App or PayPal
   * ("manual": the spot is reserved and the player sends the money). Defaults to
   * the checkout when there is one.
   */
  payWith?: "checkout" | "manual"
}

type Player = { userId: string; email: string }

function inviteCode() {
  return `${randomSuffix(5)}${randomSuffix(5)}`
}

/** The matchmaking fields frozen onto a registration (requires a complete profile with a rating). */
export async function profileSnapshotFor(tx: Executor, userId: string): Promise<ProfileSnapshot> {
  const [row] = await tx
    .select({
      fullName: playerProfiles.fullName,
      birthDate: playerProfiles.birthDate,
      completedAt: playerProfiles.completedAt,
      approvedAt: playerProfiles.approvedAt,
      debutYear: playerGames.debutYear,
      skillLevelId: playerGames.skillLevelId,
      skillRank: skillLevels.rank,
    })
    .from(playerProfiles)
    // A player has one game row: their rating and when they started playing.
    .leftJoin(playerGames, eq(playerGames.userId, playerProfiles.userId))
    .leftJoin(skillLevels, eq(skillLevels.id, playerGames.skillLevelId))
    .where(eq(playerProfiles.userId, userId))
    .limit(1)
  if (!row?.completedAt) throw new ActionError("Finish your player profile before registering.")
  if (!row.approvedAt) throw new ActionError("An admin needs to approve your player card before you can register.")
  if (row.debutYear === null || row.skillLevelId === null || row.skillRank === null) {
    throw new ActionError("Add your rating and the year you started playing to your profile before registering.")
  }
  return {
    fullName: row.fullName,
    birthDate: row.birthDate,
    debutYear: row.debutYear,
    skillLevelId: row.skillLevelId,
    skillRank: row.skillRank,
  }
}

/**
 * What a player needs before they can take a spot (or wait for one): a finished profile with
 * a rating that an admin approved, old enough, and a Baseline Rating no higher than the
 * tournament's level. Returns the profile data frozen onto the registration.
 */
export async function assertCanRegister(
  tx: Executor,
  userId: string,
  t: { gameId: string; tier: TierKey | null; rules: { gameName: string; minAge: number } },
  now: Date
) {
  const snapshot = await profileSnapshotFor(tx, userId)
  if (ageOn(snapshot.birthDate, now) < t.rules.minAge) {
    throw new ActionError(`${t.rules.gameName} tournaments are ${t.rules.minAge}+.`)
  }
  if (t.tier) {
    const rating = await ratingFor(tx, t.gameId, userId, now)
    if (rating !== null && !canEnterTier(rating, t.tier)) {
      const tier = tierByKey(t.tier)
      throw new ActionError(
        `This is a ${tier.name} tournament, for players rated ${tierRange(tier)}. Your Baseline Rating is ${formatRating(rating)}, so look for one at your level.`
      )
    }
  }
  return snapshot
}

/** Seats a captain prepaid that no teammate has claimed yet. */
export async function unclaimedPrepaidSeats(tx: Executor, teamId: string) {
  const [team] = await tx.select().from(teams).where(eq(teams.id, teamId)).limit(1)
  if (!team || team.prepaidSeats === 0) return { team, unclaimed: 0, captainPaymentId: null as string | null }
  const [captainReg] = await tx
    .select({ paymentId: registrations.paymentId })
    .from(registrations)
    .where(
      and(
        eq(registrations.teamId, teamId),
        eq(registrations.userId, team.captainUserId),
        eq(registrations.status, "confirmed")
      )
    )
    .limit(1)
  if (!captainReg?.paymentId) return { team, unclaimed: 0, captainPaymentId: null }
  const [claimed] = await tx
    .select({ n: count() })
    .from(registrations)
    .where(
      and(
        eq(registrations.teamId, teamId),
        eq(registrations.paymentId, captainReg.paymentId),
        ne(registrations.userId, team.captainUserId),
        eq(registrations.status, "confirmed")
      )
    )
  return { team, unclaimed: Math.max(0, team.prepaidSeats - claimed.n), captainPaymentId: captainReg.paymentId }
}

/**
 * Registers a player for a tournament. Capacity is checked while holding a lock
 * on the tournament row, and a pending registration holds the seat while the
 * player pays: HOLD_MINUTES for a card checkout, or until they've sent the fee
 * by Zelle, Venmo, Cash App or PayPal (see manualHoldUntil). The checkout session is created
 * after the lock is released (never hold a database lock across a network call).
 */
export async function startRegistration(
  player: Player,
  tournamentId: string,
  request: RegistrationRequest,
  now: Date,
  options: RegistrationOptions = {}
): Promise<RegistrationOutcome> {
  const prepared = await db.transaction(async (tx) => {
    const [t] = await tx.select().from(tournaments).where(eq(tournaments.id, tournamentId)).for("update").limit(1)
    if (!t || t.status === "draft") throw new ActionError("That tournament isn't open.")
    if (t.status !== "published") throw new ActionError("Registration is closed for this tournament.")
    if (now >= t.registrationDeadline) throw new ActionError("Registration has closed.")
    const { rules } = t

    // An abandoned checkout (hold expired) is released so the player can start over.
    const [existing] = await tx
      .select({
        id: registrations.id,
        status: registrations.status,
        holdExpiresAt: registrations.holdExpiresAt,
        paymentId: registrations.paymentId,
      })
      .from(registrations)
      .where(
        and(
          eq(registrations.tournamentId, t.id),
          eq(registrations.userId, player.userId),
          inArray(registrations.status, ["pending", "confirmed"])
        )
      )
      .limit(1)
    if (existing?.status === "confirmed") throw new ActionError("You're already registered for this tournament.")
    if (existing?.status === "pending") {
      // Still held (no end: they've sent a Zelle, Venmo, Cash App or PayPal payment): pick up where they left off.
      const held = existing.holdExpiresAt === null || existing.holdExpiresAt > now
      const [payment] =
        held && existing.paymentId
          ? await tx
              .select({ provider: payments.provider, url: payments.checkoutUrl })
              .from(payments)
              .where(eq(payments.id, existing.paymentId))
              .limit(1)
          : []
      if (payment?.provider === "manual")
        return { type: "reserved" as const, paymentId: existing.paymentId!, resumed: true }
      if (payment?.url) return { type: "resume" as const, paymentId: existing.paymentId!, checkoutUrl: payment.url }
      await releasePendingRegistration(tx, existing.id, existing.paymentId, "expired", now)
    }

    const snapshot = await assertCanRegister(tx, player.userId, t, now)
    // A spot held for them from the wait list is theirs to take: let it go so it counts as free for them.
    await tx
      .delete(waitlistEntries)
      .where(and(eq(waitlistEntries.tournamentId, t.id), eq(waitlistEntries.userId, player.userId)))

    const occupancy = await getOccupancy(tx, t.id, now)
    const capacity = { maxEntries: t.maxEntries, teamSize: rules.teamSize }
    const teamFormat = rules.teamSize > 1
    let teamId: string | null = null
    let seats = 1
    let purpose: PaymentPurpose = { kind: "solo" }
    let coveredBy: string | null = null

    if (request.kind === "solo") {
      if (teamFormat && !rules.allowSolo) throw new ActionError("This tournament only takes pre-made teams.")
      if (!canFit("player", capacity, occupancy)) throw new ActionError("Sorry, this tournament just filled up.")
    } else if (request.kind === "team_captain") {
      if (!teamFormat || !rules.allowTeams) throw new ActionError("This tournament doesn't take pre-made teams.")
      if (!canFit("team", capacity, occupancy)) throw new ActionError("There's no room for another team.")
      const name = request.teamName.trim()
      const [taken] = await tx
        .select({ id: teams.id })
        .from(teams)
        .where(and(eq(teams.tournamentId, t.id), sql`lower(${teams.name}) = lower(${name})`))
        .limit(1)
      if (taken) throw new ActionError("That team name is taken in this tournament.", { teamName: ["Already taken"] })
      const [team] = await tx
        .insert(teams)
        .values({
          tournamentId: t.id,
          name,
          captainUserId: player.userId,
          inviteCode: inviteCode(),
          acceptSoloFill: request.acceptSoloFill,
        })
        .returning({ id: teams.id })
      teamId = team.id
      seats = request.coverTeam && t.entryFeeCents > 0 ? rules.teamSize : 1
      purpose = { kind: "team_captain", teamName: name, acceptSoloFill: request.acceptSoloFill, coverTeam: seats > 1 }
    } else {
      const [team] = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.tournamentId, t.id), eq(teams.inviteCode, request.inviteCode)))
        .for("update")
        .limit(1)
      if (!team) throw new ActionError("That invite link isn't valid for this tournament.")
      const [captainConfirmed] = await tx
        .select({ id: registrations.id })
        .from(registrations)
        .where(
          and(
            eq(registrations.teamId, team.id),
            eq(registrations.userId, team.captainUserId),
            eq(registrations.status, "confirmed")
          )
        )
        .limit(1)
      if (!captainConfirmed) {
        const [captainSent] = await tx
          .select({ id: payments.id })
          .from(registrations)
          .innerJoin(payments, eq(payments.id, registrations.paymentId))
          .where(
            and(
              eq(registrations.teamId, team.id),
              eq(registrations.userId, team.captainUserId),
              eq(registrations.status, "pending"),
              isNotNull(payments.sentAt)
            )
          )
          .limit(1)
        throw new ActionError(
          captainSent
            ? `Team ${team.name} isn't confirmed yet: the organizers are checking your captain's payment. You can join once it's confirmed.`
            : "This team isn't confirmed yet. Ask your captain to finish registering first."
        )
      }
      const [members] = await tx
        .select({ n: count() })
        .from(registrations)
        .where(and(eq(registrations.teamId, team.id), activeRegistration(now)))
      if (members.n >= rules.teamSize) throw new ActionError(`Team ${team.name} is already full.`)
      teamId = team.id
      purpose = { kind: "team_join", teamId: team.id }
      const prepaid = await unclaimedPrepaidSeats(tx, team.id)
      if (prepaid.unclaimed > 0) coveredBy = prepaid.captainPaymentId
    }

    const mode = request.kind === "solo" ? "solo" : "team"
    // Free entry, or a seat the captain already paid for: confirmed right away.
    if (t.entryFeeCents === 0 || coveredBy) {
      const [registration] = await tx
        .insert(registrations)
        .values({
          tournamentId: t.id,
          userId: player.userId,
          status: "confirmed",
          mode,
          teamId,
          paymentId: coveredBy,
          amountCents: coveredBy ? t.entryFeeCents : 0,
          profileSnapshot: snapshot,
          confirmedAt: now,
        })
        .returning({ id: registrations.id })
      return { type: "confirmed" as const, registrationId: registration.id }
    }

    // A paid entry: by card through the checkout, or reserve the spot and send the fee by Zelle, Venmo, Cash App or PayPal.
    const ways = await loadPaymentOptions(tx)
    const payWith = options.payWith ?? (ways.checkout ? "checkout" : "manual")
    if (payWith === "checkout" ? !ways.checkout : manualMethodsOf(ways.manual).length === 0) {
      throw new ActionError("This tournament can't take entry fees right now.")
    }
    const manual = payWith === "manual"
    const holdExpiresAt = manual
      ? manualHoldUntil(now, t.registrationDeadline)
      : new Date(now.getTime() + HOLD_MINUTES * 60_000)
    const payment = await insertPayment(tx, {
      tournamentId: t.id,
      payerUserId: player.userId,
      provider: manual ? "manual" : getPaymentProvider().name,
      purpose,
      seats,
      unitAmountCents: t.entryFeeCents,
      amountCents: t.entryFeeCents * seats,
      expiresAt: holdExpiresAt,
    })
    await tx.insert(registrations).values({
      tournamentId: t.id,
      userId: player.userId,
      status: "pending",
      mode,
      teamId,
      paymentId: payment.id,
      amountCents: t.entryFeeCents,
      profileSnapshot: snapshot,
      holdExpiresAt,
    })
    if (manual) return { type: "reserved" as const, paymentId: payment.id, resumed: false }
    return {
      type: "checkout" as const,
      paymentId: payment.id,
      holdExpiresAt,
      seats,
      unitAmountCents: t.entryFeeCents,
      tournament: { id: t.id, name: t.name, slug: t.slug, gameName: rules.gameName, formatName: formatLabel(rules) },
      teamName: purpose.kind === "team_captain" ? purpose.teamName : null,
    }
  })

  if (prepared.type === "resume")
    return { status: "checkout", paymentId: prepared.paymentId, checkoutUrl: prepared.checkoutUrl }
  if (prepared.type === "confirmed") return { status: "confirmed", registrationId: prepared.registrationId }
  if (prepared.type === "reserved")
    return { status: "reserved", paymentId: prepared.paymentId, resumed: prepared.resumed }

  const checkout = prepared
  const provider = getPaymentProvider()
  try {
    const session = await provider.createCheckout({
      paymentId: checkout.paymentId,
      tournamentId: checkout.tournament.id,
      itemName: `${checkout.tournament.name} entry`,
      itemDescription:
        checkout.seats > 1
          ? `${checkout.seats} player spots for Team ${checkout.teamName} · ${checkout.tournament.gameName} ${checkout.tournament.formatName}`
          : `${checkout.tournament.gameName} ${checkout.tournament.formatName} · Baseline Tour`,
      unitAmountCents: checkout.unitAmountCents,
      quantity: checkout.seats,
      customerEmail: player.email,
      successUrl: `${env.APP_URL}/tournaments/${checkout.tournament.slug}/register/success?payment=${checkout.paymentId}`,
      cancelUrl: `${env.APP_URL}/tournaments/${checkout.tournament.slug}/register?canceled=1`,
      expiresAt: checkout.holdExpiresAt,
    })
    await db
      .update(payments)
      .set({ providerSessionId: session.providerSessionId, checkoutUrl: session.url })
      .where(eq(payments.id, checkout.paymentId))
    return { status: "checkout", paymentId: checkout.paymentId, checkoutUrl: session.url }
  } catch (error) {
    console.error("[registration] Couldn't start checkout", error)
    await db.transaction(async (tx) => {
      const [registration] = await tx
        .select({ id: registrations.id })
        .from(registrations)
        .where(eq(registrations.paymentId, checkout.paymentId))
        .limit(1)
      if (registration) await releasePendingRegistration(tx, registration.id, checkout.paymentId, "failed", new Date())
    })
    throw new ActionError("We couldn't start the payment. Please try again in a minute.")
  }
}

/**
 * Inserts a pending payment. A payment sent by hand gets a code for the Zelle
 * memo or PayPal note, unique across payments (drawn again on the rare clash).
 */
async function insertPayment(tx: Executor, values: typeof payments.$inferInsert) {
  if (values.provider !== "manual") {
    const [payment] = await tx.insert(payments).values(values).returning({ id: payments.id })
    return payment
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const [payment] = await tx
      .insert(payments)
      .values({ ...values, reference: newPaymentReference() })
      .onConflictDoNothing({ target: payments.reference })
      .returning({ id: payments.id })
    if (payment) return payment
  }
  throw new ActionError("We couldn't reserve your spot. Please try again.")
}

/** Cancels a pending registration and its payment; removes a captain's team if it has no one else. */
export async function releasePendingRegistration(
  tx: Executor,
  registrationId: string,
  paymentId: string | null,
  paymentStatus: "expired" | "failed",
  now: Date
) {
  const [registration] = await tx
    .update(registrations)
    .set({ status: "canceled", canceledAt: now, holdExpiresAt: null })
    .where(and(eq(registrations.id, registrationId), eq(registrations.status, "pending")))
    .returning({ teamId: registrations.teamId, userId: registrations.userId })
  if (paymentId) {
    await tx
      .update(payments)
      .set({ status: paymentStatus })
      .where(and(eq(payments.id, paymentId), eq(payments.status, "pending")))
  }
  if (registration?.teamId) await deleteTeamIfEmpty(tx, registration.teamId)
}

/** A team with nobody pending or confirmed is removed (frees its name and spot). */
export async function deleteTeamIfEmpty(tx: Executor, teamId: string) {
  const [active] = await tx
    .select({ n: count() })
    .from(registrations)
    .where(and(eq(registrations.teamId, teamId), inArray(registrations.status, ["pending", "confirmed"])))
  if (active.n === 0) {
    await tx.update(registrations).set({ teamId: null }).where(eq(registrations.teamId, teamId))
    await tx.delete(teams).where(eq(teams.id, teamId))
  }
}
