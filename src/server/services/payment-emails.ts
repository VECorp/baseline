import "server-only"

import { eq } from "drizzle-orm"

import {
  PayEntryFeeEmail,
  PaymentContestedEmail,
  PaymentNotReceivedEmail,
  ReservationReleasedEmail,
} from "@/emails/payment-emails"
import { db } from "@/lib/db"
import { payments, playerProfiles, tournaments, user } from "@/lib/db/schema"
import { env } from "@/lib/env"
import { formatDateTime, formatMoney } from "@/lib/format"
import { ALL_MANUAL_METHODS, cashAppUrl, METHOD_LABEL, paymentMemo, paypalMeUrl, venmoUrl } from "@/lib/payments/manual"
import { loadPaymentOptions } from "@/server/payments/options"
import { getAppTimezone } from "@/server/queries/settings"
import { activeAdmins, notify } from "./notify"

// What players hear about entry fees paid by Zelle, Venmo, Cash App or PayPal: in their
// notifications on Baseline, and by email.

async function loadPayment(paymentId: string) {
  const [row] = await db
    .select({
      payment: payments,
      email: user.email,
      name: user.name,
      fullName: playerProfiles.fullName,
      tournamentName: tournaments.name,
      slug: tournaments.slug,
    })
    .from(payments)
    .innerJoin(user, eq(user.id, payments.payerUserId))
    .leftJoin(playerProfiles, eq(playerProfiles.userId, payments.payerUserId))
    .innerJoin(tournaments, eq(tournaments.id, payments.tournamentId))
    .where(eq(payments.id, paymentId))
    .limit(1)
  if (!row) return null
  const { payment } = row
  return {
    ...row,
    firstName: firstName(row.fullName ?? row.name),
    amount: `${formatMoney(payment.amountCents)}${payment.seats > 1 ? ` for ${payment.seats} spots` : ""}`,
    registrationPath: `/me/tournaments/${row.slug}`,
    registrationUrl: `${env.APP_URL}/me/tournaments/${row.slug}`,
  }
}

/** How to pay, after a player reserves a spot. */
export async function sendPaymentInstructions(paymentId: string) {
  const [row, options, timezone] = await Promise.all([loadPayment(paymentId), loadPaymentOptions(), getAppTimezone()])
  if (!row?.payment.reference || !row.payment.expiresAt) return
  const { zelle, venmo, cashapp, paypal } = options.manual
  const holdUntil = formatDateTime(row.payment.expiresAt, timezone)
  const memo = paymentMemo(row.tournamentName, row.payment.reference)
  const cents = row.payment.amountCents
  const ways = [
    ...(zelle ? [{ label: "Zelle", value: `${zelle.recipient} (${zelle.name})` }] : []),
    ...(venmo ? [{ label: "Venmo", value: venmoUrl(venmo.handle, cents, memo) }] : []),
    ...(cashapp ? [{ label: "Cash App", value: cashAppUrl(cashapp.handle, cents) }] : []),
    ...(paypal ? [{ label: "PayPal", value: paypalMeUrl(paypal.handle, cents) }] : []),
  ]
  await notify({
    userId: row.payment.payerUserId,
    kind: "payment",
    title: `Pay ${row.amount} to keep your spot in ${row.tournamentName}`,
    body: `Send it by ${holdUntil} with "${memo}" in the memo or note, then tap I've sent it.`,
    href: row.registrationPath,
    email: {
      to: row.email,
      subject: `Pay ${row.amount} to finish registering for ${row.tournamentName}`,
      react: PayEntryFeeEmail({
        name: row.firstName,
        tournamentName: row.tournamentName,
        amount: row.amount,
        holdUntil,
        memo,
        ways,
        registrationUrl: row.registrationUrl,
        appUrl: env.APP_URL,
      }),
    },
  })
}

/** An admin couldn't find the payment, so the spot was released. */
export async function sendPaymentNotReceived(paymentId: string, note: string | null) {
  const row = await loadPayment(paymentId)
  if (!row) return
  await notify({
    userId: row.payment.payerUserId,
    kind: "payment",
    title: `We couldn't find your payment for ${row.tournamentName}`,
    body: [
      `Your spot was released.`,
      note ? `Note from the organizers: ${note}` : null,
      `If you did send it, tell them from your registration.`,
    ]
      .filter(Boolean)
      .join(" "),
    href: row.registrationPath,
    email: {
      to: row.email,
      subject: `We couldn't find your payment for ${row.tournamentName}`,
      react: PaymentNotReceivedEmail({
        name: row.firstName,
        tournamentName: row.tournamentName,
        amount: row.amount,
        reference: row.payment.reference,
        note,
        registrationUrl: row.registrationUrl,
        appUrl: env.APP_URL,
      }),
    },
  })
}

/** A reserved spot's hold ran out before the player said they'd paid. */
export async function sendReservationReleased(paymentId: string) {
  const row = await loadPayment(paymentId)
  if (!row) return
  await notify({
    userId: row.payment.payerUserId,
    kind: "payment",
    title: `Your spot in ${row.tournamentName} was released`,
    body: `We didn't hear that you'd sent the ${row.amount} entry fee. If you did, tap I've sent it on your registration.`,
    href: row.registrationPath,
    email: {
      to: row.email,
      subject: `Your spot in ${row.tournamentName} was released`,
      react: ReservationReleasedEmail({
        name: row.firstName,
        tournamentName: row.tournamentName,
        amount: row.amount,
        registrationUrl: row.registrationUrl,
        appUrl: env.APP_URL,
      }),
    },
  })
}

/** A player says they did send a payment an admin couldn't find: every admin is asked to check again. */
export async function sendPaymentContested(paymentId: string) {
  const row = await loadPayment(paymentId)
  if (!row) return
  const playerName = row.fullName ?? row.name
  const method = row.payment.method ? METHOD_LABEL[row.payment.method] : ALL_MANUAL_METHODS
  const note = row.payment.payerNote
  for (const admin of await activeAdmins()) {
    await notify({
      userId: admin.id,
      kind: "admin",
      title: `${playerName} says they did send their payment`,
      body: [
        `${row.amount} by ${method} for ${row.tournamentName}${row.payment.reference ? ` (code ${row.payment.reference})` : ""}.`,
        note ? `Their note: ${note}` : null,
      ]
        .filter(Boolean)
        .join(" "),
      href: "/admin/payments",
      email: {
        to: admin.email,
        subject: `Check ${playerName}'s payment for ${row.tournamentName} again`,
        react: PaymentContestedEmail({
          playerName,
          tournamentName: row.tournamentName,
          amount: row.amount,
          method,
          sentFrom: row.payment.sentFrom,
          reference: row.payment.reference,
          note,
          paymentsUrl: `${env.APP_URL}/admin/payments`,
          appUrl: env.APP_URL,
        }),
      },
    })
  }
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name
}
