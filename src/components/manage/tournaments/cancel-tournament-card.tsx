"use client"

import { useState } from "react"
import { LuBan } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { pluralize } from "@/lib/format"
import { cancelTournament } from "@/server/actions/tournaments"

export function CancelTournamentCard({
  tournamentId,
  name,
  paid,
}: {
  tournamentId: string
  name: string
  /** It charges an entry fee, so canceling refunds everyone (free ones have nothing to refund). */
  paid: boolean
}) {
  const [reason, setReason] = useState("")
  return (
    <Card className="border-destructive/30 [--card-spacing:--spacing(5)]">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Cancel tournament</CardTitle>
        <CardDescription>
          {paid
            ? `Cancels ${name}, refunds every payment in full and emails every registered player.`
            : `Cancels ${name} and emails every registered player.`}{" "}
          This can&apos;t be undone.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <LuBan data-icon="inline-start" aria-hidden /> Cancel tournament
            </Button>
          }
          title={`Cancel ${name}?`}
          description={
            paid
              ? "Card payments are refunded automatically. Money paid by Zelle, Venmo, Cash App, PayPal or cash goes on your Refunds to send list under Payments, so you can send it back and mark it sent."
              : "Everyone who registered is told it's off, by email and in the app, with your message."
          }
          confirmLabel={paid ? "Cancel and refund everyone" : "Cancel tournament"}
          destructive
          onConfirm={async () => {
            const result = await cancelTournament({ tournamentId, reason: reason || undefined })
            if (!result.ok) return result
            const { failedPayments, refundsToSend, paymentsToCheck } = result.data
            if (failedPayments > 0) {
              return { ok: false, error: `${failedPayments} refund(s) failed. Open Payments to retry.` }
            }
            const toDo = [
              refundsToSend ? `send back ${pluralize(refundsToSend, "refund")}` : null,
              paymentsToCheck ? `check ${pluralize(paymentsToCheck, "payment")} players sent` : null,
            ].filter(Boolean)
            toast.success(
              toDo.length ? `Tournament canceled. Under Payments, ${toDo.join(" and ")}.` : "Tournament canceled"
            )
            return { ok: true }
          }}
        >
          <Field>
            <FieldLabel htmlFor="cancel-reason">Message to players (optional)</FieldLabel>
            <Textarea
              id="cancel-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="e.g. Not enough players signed up. Sorry, everyone!"
            />
          </Field>
        </ConfirmDialog>
      </CardContent>
    </Card>
  )
}
