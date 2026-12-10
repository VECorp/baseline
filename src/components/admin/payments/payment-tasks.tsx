import { formatDateTime, formatMoney } from "@/lib/format"
import { listPaymentsToConfirm, listRefundsToSend } from "@/server/queries/manual-payments"
import { getAppTimezone } from "@/server/queries/settings"
import { PaymentsToConfirm, RefundsToSend } from "./payment-queues"

/**
 * Zelle and PayPal payments to confirm, and refunds to send back by hand: for
 * every tournament (Admin > Payments), or one (its registrations page).
 */
export async function PaymentTasks({ tournamentId }: { tournamentId?: string }) {
  const [toConfirm, toSend, timezone] = await Promise.all([
    listPaymentsToConfirm(tournamentId),
    listRefundsToSend(tournamentId),
    getAppTimezone(),
  ])
  if (!toConfirm.length && !toSend.length) return null
  const now = new Date()
  return (
    <div className="flex flex-col gap-4">
      {toConfirm.length ? (
        <PaymentsToConfirm
          showTournament={!tournamentId}
          rows={toConfirm.map((p) => ({
            paymentId: p.paymentId,
            reference: p.reference,
            amount: `${formatMoney(p.amountCents)}${p.seats > 1 ? ` · ${p.seats} spots` : ""}`,
            method: p.method,
            sentFrom: p.sentFrom,
            sentAt: p.sentAt ? formatDateTime(p.sentAt, timezone) : null,
            holdUntil: p.holdExpiresAt ? formatDateTime(p.holdExpiresAt, timezone) : null,
            holdOver: Boolean(p.holdExpiresAt && p.holdExpiresAt <= now),
            payer: { name: p.payer.name, email: p.payer.email, photoUrl: p.payer.photoUrl },
            tournament: { id: p.tournament.id, name: p.tournament.name, hostHandle: p.tournament.hostHandle },
            teamName: p.teamName,
            spotHeld: p.spotHeld,
            closed: p.tournament.status === "canceled" || p.tournament.status === "completed",
            askedAgain: p.askedAgain,
            payerNote: p.payerNote,
          }))}
        />
      ) : null}
      {toSend.length ? (
        <RefundsToSend
          showTournament={!tournamentId}
          rows={toSend.map((r) => ({
            refundId: r.refundId,
            amount: formatMoney(r.amountCents),
            method: r.method,
            sentFrom: r.sentFrom,
            reason: r.reason,
            payer: { name: r.payer.name, email: r.payer.email },
            tournament: r.tournament,
          }))}
        />
      ) : null}
    </div>
  )
}
