import { sql } from "drizzle-orm"
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"

import { user } from "./auth"
import { id, timestamps, timestamptz } from "./columns"
import { tournaments } from "./tournaments"

export const registrationStatus = pgEnum("registration_status", [
  "pending", // paying: the seat is held until holdExpiresAt, or with no end once a Zelle/PayPal payment was sent
  "confirmed", // paid (or confirmed by an admin), covered by a captain, offline or comp
  "canceled", // hold expired or checkout abandoned
  "refunded",
])
export const registrationMode = pgEnum("registration_mode", ["solo", "team"])
export const registrationSource = pgEnum("registration_source", ["online", "offline", "comp"])
export const paymentStatus = pgEnum("payment_status", [
  "pending",
  "succeeded",
  "failed", // a card payment failed, or an admin couldn't find a Zelle, Venmo, Cash App or PayPal payment
  "expired",
  "partially_refunded",
  "refunded",
  "waived", // an admin let the player in free instead
])
/** How money paid by hand moved: by Zelle, Venmo, Cash App or PayPal (the player sends it to Baseline), or cash. */
export const paymentMethod = pgEnum("payment_method", ["zelle", "paypal", "cash", "venmo", "cashapp"])
/**
 * "pending": a card refund still processing, or a refund of money paid by hand that an
 * admin still has to send back (e.g. after a cancellation). "succeeded": done.
 */
export const refundStatus = pgEnum("refund_status", ["pending", "succeeded", "failed"])
export const inviteStatus = pgEnum("invite_status", ["pending", "accepted", "declined", "revoked"])

/** A pre-made team registered by a captain. */
export const teams = pgTable(
  "teams",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    name: text().notNull(),
    captainUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    /** Secret code in the invite link: /join/{inviteCode} */
    inviteCode: text().notNull(),
    /** Open spots may be filled with solo sign-ups at the deadline. */
    acceptSoloFill: boolean().notNull().default(true),
    /** Seats the captain paid for teammates (not counting the captain). */
    prepaidSeats: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.inviteCode),
    uniqueIndex("teams_tournament_name_idx").on(t.tournamentId, sql`lower(${t.name})`),
  ]
)

export const teamInvites = pgTable(
  "team_invites",
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    invitedUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    invitedBy: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: inviteStatus().notNull().default("pending"),
    respondedAt: timestamptz(),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.teamId, t.invitedUserId), index().on(t.invitedUserId, t.status)]
)

export type PaymentPurpose =
  | { kind: "solo" }
  | { kind: "team_captain"; teamName: string; acceptSoloFill: boolean; coverTeam: boolean }
  | { kind: "team_join"; teamId: string }

/**
 * How a payment is taken:
 * - "stripe": a card payment through Stripe Checkout, confirmed by Stripe's webhook (no admin needed).
 * - "mock": the test card checkout (development and tests).
 * - "manual": the player sends the money by Zelle, Venmo, Cash App or PayPal themselves, then an admin confirms
 *   it arrived. Until then the registration is pending and holds the spot.
 * - "offline": an admin recorded money they took in person (cash, or a Zelle, Venmo, Cash App or PayPal they received).
 */
export type PaymentProviderName = "stripe" | "mock" | "manual" | "offline"

/** Card checkouts: the payment provider confirms the payment, and refunds go back through it. */
export function isCardProvider(provider: PaymentProviderName | null | undefined) {
  return provider === "stripe" || provider === "mock"
}

/** Providers where people move the money themselves, so refunds are sent back by hand. */
export const BY_HAND_PROVIDERS: readonly PaymentProviderName[] = ["manual", "offline"]

/** One checkout (or payment made by hand). A captain covering the team buys several seats. */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "restrict" }),
    payerUserId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    provider: text().$type<PaymentProviderName>().notNull(),
    /** How money paid by hand moved (manual and offline payments). Manual ones learn it when the player sends it. */
    method: paymentMethod(),
    /** Manual payments: the code the player writes in the Zelle memo or PayPal note, so it can be matched. */
    reference: text(),
    /** Manual payments: when the player said they'd sent it, and the name on the account they sent it from. */
    sentAt: timestamptz(),
    sentFrom: text(),
    /** Manual payments: what the player told the organizers, e.g. after a payment wasn't found. */
    payerNote: text(),
    /** Manual payments: the admin who confirmed it arrived (or that it didn't), and when. */
    reviewedBy: text().references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamptz(),
    /** Manual payments: what the admin told the player when they couldn't find it. */
    reviewNote: text(),
    providerSessionId: text(),
    providerPaymentId: text(),
    purpose: jsonb().$type<PaymentPurpose>().notNull(),
    seats: integer().notNull(),
    unitAmountCents: integer().notNull(),
    amountCents: integer().notNull(),
    refundedCents: integer().notNull().default(0),
    currency: text().notNull().default("usd"),
    status: paymentStatus().notNull().default("pending"),
    checkoutUrl: text(),
    expiresAt: timestamptz(),
    succeededAt: timestamptz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex().on(t.providerSessionId),
    uniqueIndex().on(t.reference),
    index().on(t.tournamentId),
    index().on(t.payerUserId),
    check("payments_amounts_check", sql`${t.amountCents} >= 0 and ${t.refundedCents} between 0 and ${t.amountCents}`),
    // Only money paid by hand has a method, and once it's settled the method is known (comps move no money).
    check(
      "payments_method_check",
      sql`case when ${t.provider} in ('manual', 'offline') then ${t.status} not in ('succeeded', 'partially_refunded', 'refunded') or ${t.amountCents} = 0 or ${t.method} is not null else ${t.method} is null end`
    ),
  ]
)

export const registrations = pgTable(
  "registrations",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    status: registrationStatus().notNull().default("pending"),
    mode: registrationMode().notNull(),
    teamId: uuid().references(() => teams.id, { onDelete: "set null" }),
    source: registrationSource().notNull().default("online"),
    /** The payment that covers this seat (the player's own, or the captain's). */
    paymentId: uuid().references(() => payments.id, { onDelete: "restrict" }),
    /** What this seat contributed to the prize pool, in cents. */
    amountCents: integer().notNull().default(0),
    refundedCents: integer().notNull().default(0),
    /** While pending: when the held seat is released. Null while an admin checks a Zelle, Venmo, Cash App or PayPal payment the player sent. */
    holdExpiresAt: timestamptz(),
    /** Matchmaking-relevant profile data frozen at registration. */
    profileSnapshot: jsonb().$type<ProfileSnapshot>().notNull(),
    note: text(),
    confirmedAt: timestamptz(),
    canceledAt: timestamptz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("registrations_active_player_idx")
      .on(t.tournamentId, t.userId)
      .where(sql`${t.status} in ('pending', 'confirmed')`),
    index().on(t.tournamentId, t.status),
    index().on(t.userId),
    index().on(t.teamId),
    index().on(t.paymentId),
  ]
)

export type ProfileSnapshot = {
  fullName: string
  birthDate: string
  debutYear: number
  skillLevelId: string
  skillRank: number
}

export const refunds = pgTable(
  "refunds",
  {
    id: id(),
    paymentId: uuid()
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    registrationId: uuid().references(() => registrations.id, { onDelete: "set null" }),
    amountCents: integer().notNull(),
    providerRefundId: text(),
    status: refundStatus().notNull().default("pending"),
    reason: text(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index().on(t.paymentId), check("refunds_amount_check", sql`${t.amountCents} > 0`)]
)

/** Webhook/provider events already processed, for idempotency. */
export const paymentEvents = pgTable("payment_events", {
  id: text().primaryKey(),
  provider: text().notNull(),
  type: text().notNull(),
  receivedAt: timestamptz().notNull().defaultNow(),
})

/**
 * Players waiting for a spot in a full tournament, first come first served. When a spot
 * opens the first one is let in: free entry confirms right away; a paid entry is offered
 * (the spot is held until offerExpiresAt, and they register and pay as usual).
 */
export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: id(),
    tournamentId: uuid()
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** A spot opened and is held for them to register for. */
    offeredAt: timestamptz(),
    offerExpiresAt: timestamptz(),
    createdAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [uniqueIndex().on(t.tournamentId, t.userId), index().on(t.tournamentId, t.createdAt)]
)
