// Entry fees paid by Zelle, Venmo, Cash App or PayPal: a player reserves a spot, sends the money
// themselves and says so, and an admin confirms it arrived. Only then are they
// registered, counted in the prize pool and drawn into the brackets. Money that
// has to go back is sent by hand, so it waits in Refunds to send.
import { and, eq } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { db } from "@/lib/db"
import { entryMembers, notifications, payments, refunds, registrations, teams, user } from "@/lib/db/schema"
import { sendEmailSafely } from "@/lib/email/send"
import { env } from "@/lib/env"
import { MANUAL_HOLD_HOURS, REFERENCE_PATTERN } from "@/lib/payments/manual"
import { adminConfirmPayment, adminWaiveFee } from "@/server/actions/admin-payments"
import { markNotificationsRead } from "@/server/actions/notifications"
import { register } from "@/server/actions/registration"
import { listPaymentsToConfirm } from "@/server/queries/manual-payments"
import { countMyUnreadNotifications } from "@/server/queries/notifications"
import { NOT_FOUND } from "@/server/errors"
import { getTournamentMoney } from "@/server/queries/payments"
import { runAfterCallbacks, scheduleAfter } from "@/test/after"
import { resetDatabase } from "@/test/db"
import {
  createPlayer,
  createTournamentFor,
  registerFree,
  registerPaid,
  seedGame,
  turnOnManualPayments,
  type TestPlayer,
  type TestTournament,
} from "@/test/fixtures"
import { managedByAdmin } from "@/test/authz"
import { actAs } from "@/test/session"
import { generateBrackets } from "./brackets"
import {
  cancelManualReservation,
  contestMissingPayment,
  declineManualPayment,
  markManualPaymentSent,
  markRefundSent,
  waiveEntryFee,
} from "./manual-payments"
import { cancelTournament, fulfillPayment, releaseExpiredHolds } from "./payments"
import { startRegistration, type RegistrationRequest } from "./registration"
import { getOccupancy } from "./tournaments"

const HOUR = 60 * 60 * 1000
const original = env.PAYMENTS_PROVIDER

/** Production: no card checkout, so paid entries are paid by Zelle, Venmo, Cash App or PayPal. */
async function setup({ maxEntries = 16, format = "Singles" }: { maxEntries?: number; format?: string } = {}) {
  env.PAYMENTS_PROVIDER = "none"
  await turnOnManualPayments()
  const game = await seedGame()
  const t = await createTournamentFor(game, { format, maxEntries, fee: 10 })
  const admin = await createPlayer(game, { name: "Alex Admin" })
  return { game, t, admin }
}

async function reserve(
  t: TestTournament,
  player: TestPlayer,
  now = new Date(),
  request: RegistrationRequest = { kind: "solo" }
) {
  const outcome = await startRegistration({ userId: player.id, email: player.email }, t.id, request, now)
  if (outcome.status !== "reserved") throw new Error(`expected a reservation, got ${outcome.status}`)
  return outcome.paymentId
}

const paymentRow = async (id: string) => (await db.select().from(payments).where(eq(payments.id, id)))[0]
const registrationOf = async (t: TestTournament, player: TestPlayer) =>
  (
    await db
      .select()
      .from(registrations)
      .where(and(eq(registrations.tournamentId, t.id), eq(registrations.userId, player.id)))
      .orderBy(registrations.createdAt)
  ).at(-1)!
const emailsTo = (email: string) =>
  vi
    .mocked(sendEmailSafely)
    .mock.calls.map(([message]) => message)
    .filter((message) => message.to === email)
const confirm = async (
  paymentId: string,
  admin: TestPlayer,
  now = new Date(),
  method: "zelle" | "paypal" | null = null
) =>
  fulfillPayment(paymentId, null, now, scheduleAfter, {
    tournamentId: (await paymentRow(paymentId)).tournamentId,
    actorId: admin.id,
    method,
  })
const notificationsOf = (player: TestPlayer) =>
  db.select().from(notifications).where(eq(notifications.userId, player.id)).orderBy(notifications.createdAt)
/** Makes a test player an admin, and signs them in. */
async function signInAsAdmin(admin: TestPlayer) {
  await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
  actAs({ id: admin.id, name: admin.fullName, email: admin.email, role: "admin" })
}

describe("entry fees paid by Zelle, Venmo, Cash App or PayPal", () => {
  beforeEach(async () => {
    await resetDatabase()
    vi.mocked(sendEmailSafely).mockClear()
  })
  afterEach(() => {
    env.PAYMENTS_PROVIDER = original
  })

  it("reserves a spot with a payment code, holds it for a day and emails how to pay", async () => {
    const { game, t } = await setup()
    const player = await createPlayer(game, { name: "Jordan Lee" })
    actAs({ id: player.id, name: player.fullName, email: player.email })
    const before = Date.now()
    const result = await register({ tournamentId: t.id, request: { kind: "solo" } })
    if (!result.ok || result.data.status !== "reserved") throw new Error("expected a reservation")

    const payment = await paymentRow(result.data.paymentId)
    expect(payment).toMatchObject({ provider: "manual", status: "pending", amountCents: 1000, method: null })
    expect(payment.reference).toMatch(REFERENCE_PATTERN)
    const holdHours = (payment.expiresAt!.getTime() - before) / HOUR
    expect(holdHours).toBeGreaterThan(MANUAL_HOLD_HOURS - 0.1)
    expect(holdHours).toBeLessThan(MANUAL_HOLD_HOURS + 0.1)
    const registration = await registrationOf(t, player)
    expect(registration).toMatchObject({ status: "pending", holdExpiresAt: payment.expiresAt })
    expect((await getOccupancy(db, t.id, new Date())).players).toBe(1)

    await runAfterCallbacks()
    const [instructions] = emailsTo(player.email)
    expect(instructions.subject).toBe(`Pay $10 to finish registering for ${t.name}`)

    // Registering again picks the same reservation back up, without another email.
    const again = await register({ tournamentId: t.id, request: { kind: "solo" } })
    expect(again.ok && again.data).toMatchObject({ status: "reserved", paymentId: payment.id, resumed: true })
    await runAfterCallbacks()
    expect(emailsTo(player.email)).toHaveLength(1)
  })

  it("holds the spot until an admin confirms the payment, and only then registers the player", async () => {
    const { game, t, admin } = await setup()
    const [jordan, sam] = await Promise.all([createPlayer(game), createPlayer(game)])
    const now = new Date()
    const [jordanPays, samPays] = [await reserve(t, jordan, now), await reserve(t, sam, now)]

    expect(
      await markManualPaymentSent(jordanPays, jordan.id, { method: "zelle", sentFrom: "Jordan Lee" }, now)
    ).toEqual({ kind: "held" })
    const sent = await paymentRow(jordanPays)
    expect(sent).toMatchObject({ status: "pending", method: "zelle", sentFrom: "Jordan Lee", expiresAt: null })
    expect((await registrationOf(t, jordan)).holdExpiresAt).toBeNull()

    // A day later, Sam's unpaid hold is released but Jordan's sent payment keeps its spot.
    const later = new Date(now.getTime() + (MANUAL_HOLD_HOURS + 1) * HOUR)
    await releaseExpiredHolds(later)
    expect((await registrationOf(t, sam)).status).toBe("canceled")
    expect((await registrationOf(t, jordan)).status).toBe("pending")
    expect((await getOccupancy(db, t.id, later)).players).toBe(1)
    expect((await getTournamentMoney(await managedByAdmin(t.id))).netCents).toBe(0)
    expect((await paymentRow(samPays)).status).toBe("expired")

    // Not in the brackets until it's confirmed.
    await registerPaid(t, await createPlayer(game))
    await generateBrackets(t.id, { actorId: null, auto: false }, later)
    const drawn = () => db.select().from(entryMembers).where(eq(entryMembers.tournamentId, t.id))
    expect((await drawn()).map((m) => m.userId)).not.toContain(jordan.id)

    expect(await confirm(jordanPays, admin, later)).toMatchObject({ kind: "confirmed" })
    const confirmed = await paymentRow(jordanPays)
    expect(confirmed).toMatchObject({ status: "succeeded", method: "zelle", reviewedBy: admin.id })
    expect((await registrationOf(t, jordan)).status).toBe("confirmed")
    expect((await getTournamentMoney(await managedByAdmin(t.id))).netCents).toBe(2000)
    await runAfterCallbacks()
    expect(emailsTo(jordan.email).map((m) => m.subject)).toContain(`You're in: ${t.name}`)

    await generateBrackets(t.id, { actorId: null, auto: false }, later)
    expect((await drawn()).map((m) => m.userId)).toContain(jordan.id)
  })

  it("asks how they paid when the player never said, and only lets admins confirm", async () => {
    const { game, t, admin } = await setup()
    const player = await createPlayer(game)
    const paymentId = await reserve(t, player)

    await expect(confirm(paymentId, admin)).rejects.toThrow(/choose how they paid/i)
    expect((await paymentRow(paymentId)).status).toBe("pending")

    actAs({ id: player.id, name: player.fullName, email: player.email })
    expect(await adminConfirmPayment({ paymentId, method: "paypal" })).toEqual({ ok: false, error: NOT_FOUND })
    actAs({ id: admin.id, name: admin.fullName, email: admin.email, role: "admin" })
    const result = await adminConfirmPayment({ paymentId, method: "paypal" })
    expect(result.ok && result.data.kind).toBe("confirmed")
    expect(await paymentRow(paymentId)).toMatchObject({ status: "succeeded", method: "paypal" })
  })

  it("releases the spot when the admin can't find the payment, and tells the player", async () => {
    const { game, t, admin } = await setup({ maxEntries: 2 })
    const [player, next] = await Promise.all([createPlayer(game), createPlayer(game)])
    // One of the two spots is taken.
    await registerPaid(t, await createPlayer(game))
    const paymentId = await reserve(t, player)
    await markManualPaymentSent(paymentId, player.id, { method: "paypal", sentFrom: "Pat Lee" }, new Date())
    await expect(reserve(t, next)).rejects.toThrow(/filled up/i)

    await declineManualPayment(
      t.id,
      paymentId,
      { actorId: admin.id, note: "Nothing came in from Pat Lee." },
      new Date(),
      scheduleAfter
    )
    expect(await paymentRow(paymentId)).toMatchObject({ status: "failed", reviewedBy: admin.id })
    expect((await registrationOf(t, player)).status).toBe("canceled")
    await runAfterCallbacks()
    expect(emailsTo(player.email).map((m) => m.subject)).toEqual([`We couldn't find your payment for ${t.name}`])
    await expect(
      markManualPaymentSent(paymentId, player.id, { method: "paypal", sentFrom: "Pat Lee" }, new Date())
    ).rejects.toThrow(/couldn't find this payment/i)

    // The spot is open again.
    expect(await reserve(t, next)).toBeTruthy()
  })

  it("releases a reservation nobody paid for, but takes a late \"I've sent it\" back while there's room", async () => {
    const { game, t } = await setup()
    const player = await createPlayer(game)
    const now = new Date()
    const paymentId = await reserve(t, player, now)
    const later = new Date(now.getTime() + (MANUAL_HOLD_HOURS + 1) * HOUR)

    await releaseExpiredHolds(later, scheduleAfter)
    expect((await paymentRow(paymentId)).status).toBe("expired")
    await runAfterCallbacks()
    expect(emailsTo(player.email).map((m) => m.subject)).toEqual([`Your spot in ${t.name} was released`])

    expect(
      await markManualPaymentSent(paymentId, player.id, { method: "zelle", sentFrom: "Jordan Lee" }, later)
    ).toEqual({ kind: "held" })
    expect(await paymentRow(paymentId)).toMatchObject({ status: "pending", expiresAt: null })
    expect(await registrationOf(t, player)).toMatchObject({ status: "pending", holdExpiresAt: null })
  })

  it("sends the money back when the spot was taken before the player said they'd paid", async () => {
    const { game, t, admin } = await setup({ maxEntries: 2 })
    const [slow, fast] = await Promise.all([createPlayer(game), createPlayer(game)])
    await registerPaid(t, await createPlayer(game))
    const now = new Date()
    const slowPays = await reserve(t, slow, now)
    const later = new Date(now.getTime() + (MANUAL_HOLD_HOURS + 1) * HOUR)
    // The hold ran out (not swept yet), and someone else took the last spot.
    const fastPays = await reserve(t, fast, later)
    await confirm(fastPays, admin, later, "zelle")

    expect(await markManualPaymentSent(slowPays, slow.id, { method: "zelle", sentFrom: "Sam Slow" }, later)).toEqual({
      kind: "spot_gone",
    })
    expect((await registrationOf(t, slow)).status).toBe("canceled")
    expect((await paymentRow(slowPays)).status).toBe("pending")

    expect(await confirm(slowPays, admin, later)).toEqual({ kind: "refund_needed", reason: "full" })
    expect(await paymentRow(slowPays)).toMatchObject({ status: "refunded", refundedCents: 1000 })
    const [owed] = await db.select().from(refunds).where(eq(refunds.paymentId, slowPays))
    expect(owed).toMatchObject({ status: "pending", amountCents: 1000 })
    expect(emailsTo(slow.email).map((m) => m.subject)).toEqual([`Refund for ${t.name}`])

    await markRefundSent(t.id, owed.id, scheduleAfter)
    expect((await db.select().from(refunds).where(eq(refunds.id, owed.id)))[0].status).toBe("succeeded")
    await runAfterCallbacks()
    expect(emailsTo(slow.email)).toHaveLength(2)
    await expect(markRefundSent(t.id, owed.id)).rejects.toThrow(/already marked sent/i)
  })

  it("owes back money paid by hand when a tournament is canceled, and keeps payments to check", async () => {
    const { game, t, admin } = await setup()
    const [paid, sent, cash, comped] = await Promise.all([
      createPlayer(game),
      createPlayer(game),
      createPlayer(game),
      createPlayer(game),
    ])
    const paidPays = await reserve(t, paid)
    await confirm(paidPays, admin, new Date(), "zelle")
    const sentPays = await reserve(t, sent)
    await markManualPaymentSent(sentPays, sent.id, { method: "paypal", sentFrom: "Riley Sent" }, new Date())
    await registerPaid(t, cash)
    // Playing free records a $0 payment: nothing to send back.
    await registerFree(t, comped)
    vi.mocked(sendEmailSafely).mockClear()

    const result = await cancelTournament(
      t.id,
      "The servers went down.",
      { actorId: admin.id, kind: "admin" },
      new Date()
    )
    expect(result).toEqual({ refundedPayments: 2, failedPayments: 0, refundsToSend: 2, paymentsToCheck: 1 })
    const owed = await db.select().from(refunds).where(eq(refunds.status, "pending"))
    expect(owed.map((r) => r.amountCents)).toEqual([1000, 1000])
    // The payment nobody confirmed yet stays for the admin to check.
    expect((await paymentRow(sentPays)).status).toBe("pending")
    expect((await registrationOf(t, sent)).status).toBe("pending")
    for (const player of [paid, sent, cash, comped]) {
      expect(emailsTo(player.email).map((m) => m.subject)).toEqual([`${t.name} has been canceled`])
    }

    // Running it again doesn't owe anyone twice.
    await cancelTournament(t.id, "The servers went down.", { actorId: admin.id, kind: "admin" }, new Date())
    expect(await db.select().from(refunds).where(eq(refunds.status, "pending"))).toHaveLength(2)

    // Confirming the sent payment now owes it back too.
    expect(await confirm(sentPays, admin)).toEqual({ kind: "refund_needed", reason: "canceled" })
    expect(await db.select().from(refunds).where(eq(refunds.status, "pending"))).toHaveLength(3)
  })

  it("lets a player give up a reservation before paying, but not after saying they sent it", async () => {
    const { game, t } = await setup()
    const [quits, sends] = await Promise.all([createPlayer(game), createPlayer(game)])
    const quitsPays = await reserve(t, quits)
    const sendsPays = await reserve(t, sends)

    await expect(cancelManualReservation(quitsPays, sends.id, new Date())).rejects.toThrow(/not found/i)
    await cancelManualReservation(quitsPays, quits.id, new Date())
    expect((await registrationOf(t, quits)).status).toBe("canceled")
    expect((await paymentRow(quitsPays)).status).toBe("expired")

    await markManualPaymentSent(sendsPays, sends.id, { method: "zelle", sentFrom: "Sky Sends" }, new Date())
    await expect(cancelManualReservation(sendsPays, sends.id, new Date())).rejects.toThrow(/check it first/i)
  })

  it("covers the whole team with the captain's payment, once it's confirmed", async () => {
    const { game, t, admin } = await setup({ format: "Doubles", maxEntries: 4 })
    const [captain, mate] = await Promise.all([createPlayer(game), createPlayer(game)])
    const paymentId = await reserve(t, captain, new Date(), {
      kind: "team_captain",
      teamName: "Spin Doctors",
      acceptSoloFill: true,
      coverTeam: true,
    })
    expect(await paymentRow(paymentId)).toMatchObject({ seats: 2, amountCents: 2000 })
    const registration = await registrationOf(t, captain)
    const [team] = await db.select().from(teams).where(eq(teams.id, registration.teamId!))
    const join = () =>
      startRegistration(
        { userId: mate.id, email: mate.email },
        t.id,
        { kind: "team_join", inviteCode: team.inviteCode },
        new Date()
      )

    await markManualPaymentSent(paymentId, captain.id, { method: "zelle", sentFrom: "Casey Captain" }, new Date())
    await expect(join()).rejects.toThrow(/checking your captain's payment/i)

    await confirm(paymentId, admin)
    expect(await join()).toMatchObject({ status: "confirmed" })
  })
})

describe("letting players in free, asking again, and notifications", () => {
  beforeEach(async () => {
    await resetDatabase()
    vi.mocked(sendEmailSafely).mockClear()
  })
  afterEach(() => {
    env.PAYMENTS_PROVIDER = original
  })

  it("lets only an admin let a player in free instead of waiting for their payment", async () => {
    const { game, t, admin } = await setup()
    const player = await createPlayer(game, { name: "Jordan Lee" })
    const paymentId = await reserve(t, player)

    actAs({ id: player.id, name: player.fullName, email: player.email })
    expect(await adminWaiveFee({ paymentId })).toEqual({ ok: false, error: NOT_FOUND })

    await signInAsAdmin(admin)
    expect((await adminWaiveFee({ paymentId })).ok).toBe(true)
    expect(await paymentRow(paymentId)).toMatchObject({ status: "waived", reviewedBy: admin.id })
    expect(await registrationOf(t, player)).toMatchObject({ status: "confirmed", amountCents: 0 })
    // They hold a spot, but nothing goes into the prize pool.
    expect((await getOccupancy(db, t.id, new Date())).players).toBe(1)
    expect((await getTournamentMoney(await managedByAdmin(t.id))).netCents).toBe(0)

    await runAfterCallbacks()
    expect(emailsTo(player.email).map((m) => m.subject)).toEqual([`You're in: ${t.name}`])
    const [notice] = await notificationsOf(player)
    expect(notice).toMatchObject({
      kind: "registration",
      title: `You're in: ${t.name}`,
      href: `/me/tournaments/${t.slug}`,
    })
    expect(notice.body).toContain("waived your entry fee")

    expect(await adminWaiveFee({ paymentId })).toEqual({ ok: false, error: "Their entry fee was already waived." })
  })

  it("sends back a card payment made after the fee was waived, and keeps the player in", async () => {
    const game = await seedGame()
    const t = await createTournamentFor(game, { format: "Singles", fee: 10 })
    const [player, admin] = await Promise.all([createPlayer(game), createPlayer(game)])
    const checkout = await startRegistration(
      { userId: player.id, email: player.email },
      t.id,
      { kind: "solo" },
      new Date()
    )
    if (checkout.status !== "checkout") throw new Error("expected a checkout")

    await waiveThenPay(checkout.paymentId, admin)
    expect(await paymentRow(checkout.paymentId)).toMatchObject({ status: "refunded", refundedCents: 1000 })
    expect(await registrationOf(t, player)).toMatchObject({ status: "confirmed", amountCents: 0 })
  })

  it("lets a player ask the organizers to check again after their payment wasn't found", async () => {
    const { game, t, admin } = await setup()
    await db.update(user).set({ role: "admin" }).where(eq(user.id, admin.id))
    const player = await createPlayer(game, { name: "Pat Lee" })
    const paymentId = await reserve(t, player)
    await markManualPaymentSent(paymentId, player.id, { method: "zelle", sentFrom: "Pat Lee" }, new Date())
    await declineManualPayment(
      t.id,
      paymentId,
      { actorId: admin.id, note: "Nothing came in from Pat Lee." },
      new Date(),
      scheduleAfter
    )
    await runAfterCallbacks()
    expect(await paymentRow(paymentId)).toMatchObject({ status: "failed", reviewNote: "Nothing came in from Pat Lee." })
    const [declined] = await notificationsOf(player)
    expect(declined.title).toBe(`We couldn't find your payment for ${t.name}`)
    expect(declined.body).toContain("Nothing came in from Pat Lee.")

    // They did send it, from a parent's account.
    await expect(
      markManualPaymentSent(paymentId, player.id, { method: "zelle", sentFrom: "Pat Lee" }, new Date())
    ).rejects.toThrow(/I did send it/)
    const outcome = await contestMissingPayment(
      paymentId,
      player.id,
      { method: "zelle", sentFrom: "Robin Lee", note: "Sent Friday at 6 PM from my mom's account." },
      new Date(),
      scheduleAfter
    )
    expect(outcome).toEqual({ kind: "held" })
    expect(await paymentRow(paymentId)).toMatchObject({
      status: "pending",
      sentFrom: "Robin Lee",
      payerNote: "Sent Friday at 6 PM from my mom's account.",
    })
    expect(await registrationOf(t, player)).toMatchObject({ status: "pending", holdExpiresAt: null })

    // Every admin hears about it, in Baseline and by email.
    await runAfterCallbacks()
    expect(emailsTo(admin.email).map((m) => m.subject)).toEqual([`Check Pat Lee's payment for ${t.name} again`])
    const [ask] = await notificationsOf(admin)
    expect(ask).toMatchObject({
      kind: "admin",
      title: "Pat Lee says they did send their payment",
      href: "/admin/payments",
    })
    expect(ask.body).toContain("Sent Friday at 6 PM")
    await signInAsAdmin(admin)
    expect(await listPaymentsToConfirm(t.id)).toMatchObject([
      { paymentId, askedAgain: true, payerNote: "Sent Friday at 6 PM from my mom's account." },
    ])

    await expect(
      contestMissingPayment(paymentId, player.id, { method: "zelle", sentFrom: "Robin Lee", note: null }, new Date())
    ).rejects.toThrow(/haven't marked this payment as not received/)
    expect(await confirm(paymentId, admin)).toMatchObject({ kind: "confirmed" })
  })

  it("puts everything a player is emailed about their entry in their notifications too", async () => {
    const { game, t, admin } = await setup()
    const player = await createPlayer(game)
    actAs({ id: player.id, name: player.fullName, email: player.email })
    const result = await register({ tournamentId: t.id, request: { kind: "solo" } })
    if (!result.ok || result.data.status !== "reserved") throw new Error("expected a reservation")
    // The reservation email goes out right after the response, before anything else happens.
    await runAfterCallbacks()
    await markManualPaymentSent(result.data.paymentId, player.id, { method: "paypal", sentFrom: "Sam Pay" }, new Date())
    await confirm(result.data.paymentId, admin)
    await runAfterCallbacks()
    await cancelTournament(t.id, "The servers went down.", { actorId: admin.id, kind: "admin" }, new Date())
    const [owed] = await db.select().from(refunds).where(eq(refunds.paymentId, result.data.paymentId))
    await markRefundSent(t.id, owed.id, scheduleAfter)
    await runAfterCallbacks()

    const titles = (await notificationsOf(player)).map((n) => n.title)
    expect(titles).toEqual([
      `Pay $10 to keep your spot in ${t.name}`,
      `You're in: ${t.name}`,
      `${t.name} is canceled`,
      `Refund for ${t.name}`,
    ])
    expect(emailsTo(player.email)).toHaveLength(titles.length)
    const canceled = (await notificationsOf(player))[2]
    expect(canceled.body).toBe(
      "From the organizers: The servers went down. The organizers will send your $10 back with PayPal."
    )

    expect(await countMyUnreadNotifications(player.id)).toBe(4)
    expect(await markNotificationsRead({})).toEqual({ ok: true, data: { read: 4 } })
    expect(await countMyUnreadNotifications(player.id)).toBe(0)
  })
})

/** An admin waives the fee while the player's card checkout is still open, then the card payment arrives. */
async function waiveThenPay(paymentId: string, admin: TestPlayer) {
  await waiveEntryFee((await paymentRow(paymentId)).tournamentId, paymentId, admin.id, new Date())
  return fulfillPayment(paymentId, "pi_after_waive", new Date())
}
