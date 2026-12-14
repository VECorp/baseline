"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { LuCheck, LuGift, LuUndo2 } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { MANUAL_METHODS, METHOD_LABEL, type ManualMethod, type PaymentMethod } from "@/lib/payments/manual"
import { cn } from "@/lib/utils"
import {
  adminConfirmPayment,
  adminDeclinePayment,
  adminMarkRefundSent,
  adminWaiveFee,
} from "@/server/actions/admin-payments"
import type { FulfillOutcome } from "@/server/services/payments"

export type ConfirmRow = {
  paymentId: string
  reference: string | null
  /** "$10", or "$40 · 4 spots". */
  amount: string
  method: ManualMethod | null
  sentFrom: string | null
  /** Preformatted times. */
  sentAt: string | null
  holdUntil: string | null
  /** The hold ran out before they said they'd paid (not released yet). */
  holdOver: boolean
  payer: { name: string; email: string; photoUrl: string | null }
  tournament: { id: string; name: string; hostHandle: string }
  teamName: string | null
  /** False when their spot was taken before they said they'd paid: confirming sends the money back. */
  spotHeld: boolean
  /** Confirming can't keep their spot (the tournament was canceled or is over). */
  closed: boolean
  /** They said they did send it after it was marked not received, with this note. */
  askedAgain: boolean
  payerNote: string | null
}

export type RefundRow = {
  refundId: string
  amount: string
  method: PaymentMethod
  sentFrom: string | null
  reason: string | null
  payer: { name: string; email: string }
  tournament: { id: string; name: string; hostHandle: string }
}

const REFUND_NOTE: Record<Extract<FulfillOutcome, { kind: "refund_needed" }>["reason"], string> = {
  full: "the tournament filled up",
  closed: "registration closed",
  canceled: "the tournament was canceled",
  finished: "the tournament is over",
  expired: "their team was released",
  duplicate: "they registered again",
  waived: "their fee was already waived",
}

/**
 * Zelle and PayPal payments players say they've sent, then spots reserved by
 * players who haven't said so yet (in case the money came in anyway).
 */
export function PaymentsToConfirm({ rows, showTournament }: { rows: ConfirmRow[]; showTournament: boolean }) {
  const sent = rows.filter((row) => row.sentAt)
  const reserved = rows.filter((row) => !row.sentAt)
  return (
    <section aria-labelledby="to-confirm-heading" className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b px-4 py-3">
        <h2 id="to-confirm-heading" className="flex items-center gap-2 text-sm font-medium">
          Payments to confirm {sent.length ? <Badge variant="secondary">{sent.length}</Badge> : null}
        </h2>
        <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
          {sent.length
            ? "Find each one in your Zelle, Venmo, Cash App or PayPal, then confirm it. Players are registered once you do."
            : "Nobody has told us they've sent a payment yet."}
        </p>
      </div>
      {sent.length ? (
        <ul className="divide-y">
          {sent.map((row) => (
            <ConfirmItem key={row.paymentId} row={row} showTournament={showTournament} />
          ))}
        </ul>
      ) : null}
      {reserved.length ? (
        <>
          <div className={cn("bg-muted/40 px-4 py-2", sent.length && "border-t")}>
            <h3 className="text-xs font-medium">Reserved, not sent yet ({reserved.length})</h3>
            <p className="text-xs text-pretty text-muted-foreground">
              These players haven&apos;t said they&apos;ve paid. If their money came in anyway, confirm it here.
            </p>
          </div>
          <ul className="divide-y border-t">
            {reserved.map((row) => (
              <ConfirmItem key={row.paymentId} row={row} showTournament={showTournament} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}

function ConfirmItem({ row, showTournament }: { row: ConfirmRow; showTournament: boolean }) {
  const [pending, startTransition] = useTransition()
  const [method, setMethod] = useState<ManualMethod | null>(row.method)
  const first = row.payer.name.split(/\s+/)[0]

  function confirm() {
    if (!method) return
    startTransition(async () => {
      const result = await adminConfirmPayment({ paymentId: row.paymentId, method })
      if (!result.ok) return void toast.error(result.error)
      if (result.data.kind === "refund_needed") {
        toast.warning(`Confirmed, but ${REFUND_NOTE[result.data.reason]}, so send ${first}'s ${row.amount} back.`)
      } else toast.success(`${row.payer.name} is in`)
    })
  }

  // The code first: it's what the admin looks for in the Zelle memo or PayPal note.
  const details = [
    row.reference,
    row.sentFrom ? `from ${row.sentFrom}` : null,
    row.sentAt ? `sent ${row.sentAt}` : row.holdOver ? `hold ended ${row.holdUntil}` : `held until ${row.holdUntil}`,
  ].filter(Boolean)

  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <PlayerAvatar name={row.payer.name} photoUrl={row.payer.photoUrl} className="size-9" />
        <div className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-medium">{row.payer.name}</span>
            <span className="tabular-nums">{row.amount}</span>
            {row.method ? <Badge variant="outline">{METHOD_LABEL[row.method]}</Badge> : null}
            {row.askedAgain ? <Badge variant="secondary">Asked again</Badge> : null}
            {!row.spotHeld ? <Badge variant="destructive">Spot taken</Badge> : null}
          </p>
          <p className="text-xs text-pretty text-muted-foreground">{details.join(" · ")}</p>
          {row.payerNote ? (
            <p className="text-xs text-pretty">
              <span className="text-muted-foreground">Their note: </span>
              {row.payerNote}
            </p>
          ) : null}
          {showTournament || row.teamName ? (
            <p className="truncate text-xs text-muted-foreground">
              {showTournament ? (
                <Link
                  href={manageTournamentPath(row.tournament.hostHandle, row.tournament.id, "registrations")}
                  className="underline-offset-4 hover:text-foreground hover:underline"
                >
                  {row.tournament.name}
                </Link>
              ) : null}
              {showTournament && row.teamName ? " · " : ""}
              {row.teamName ? `Team ${row.teamName}` : ""}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {!row.method ? (
          <ToggleGroup
            value={method ? [method] : []}
            onValueChange={(next) => setMethod((next[0] as ManualMethod | undefined) ?? null)}
            variant="outline"
            size="sm"
            spacing={1}
            className="flex-wrap"
            aria-label={`How ${first} paid`}
          >
            {MANUAL_METHODS.map((m) => (
              <ToggleGroupItem
                key={m}
                value={m}
                className="px-2.5 data-pressed:bg-primary data-pressed:text-primary-foreground"
              >
                {METHOD_LABEL[m]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : null}
        <Button
          size="sm"
          onClick={confirm}
          disabled={pending || !method}
          title={method ? undefined : `Choose how ${first} paid first`}
        >
          {pending ? <Spinner data-icon="inline-start" /> : <LuCheck data-icon="inline-start" aria-hidden />}
          {row.spotHeld && !row.closed ? "Confirm" : "Confirm and refund"}
        </Button>
        <DeclineButton row={row} first={first} />
        {row.closed ? null : (
          <WaiveFeeButton paymentId={row.paymentId} name={row.payer.name} sent={Boolean(row.sentAt)} />
        )}
      </div>
    </li>
  )
}

/** The host's override: let a player in free instead of waiting for their payment. */
export function WaiveFeeButton({
  paymentId,
  name,
  sent,
  size = "sm",
}: {
  paymentId: string
  name: string
  /** They said they'd sent money, which you'd then send back. */
  sent: boolean
  size?: "sm" | "default"
}) {
  const first = name.split(/\s+/)[0]
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size={size}>
          <LuGift data-icon="inline-start" aria-hidden /> Accept for free
        </Button>
      }
      title={`Let ${first} in for free?`}
      description={`${name}'s entry fee is waived and they're registered right away. We'll let them know.${
        sent ? ` They said they'd sent money, so if it shows up, send it back to them.` : ""
      }`}
      confirmLabel="Accept for free"
      successMessage={`${name} is in, free`}
      onConfirm={async () => {
        const result = await adminWaiveFee({ paymentId })
        return result.ok ? { ok: true } : result
      }}
    />
  )
}

function DeclineButton({ row, first }: { row: ConfirmRow; first: string }) {
  const [note, setNote] = useState("")
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm">
          Not received
        </Button>
      }
      title={`Didn't get ${first}'s payment?`}
      description={`Their spot is released, and they get an email saying you couldn't find their ${row.amount} payment${row.reference ? ` (code ${row.reference})` : ""}.`}
      confirmLabel="Release their spot"
      destructive
      successMessage={`${row.payer.name}'s spot was released`}
      onConfirm={async () => {
        const result = await adminDeclinePayment({ paymentId: row.paymentId, note: note || undefined })
        return result.ok ? { ok: true } : result
      }}
    >
      <Field>
        <FieldLabel htmlFor={`decline-note-${row.paymentId}`}>Note to {first} (optional)</FieldLabel>
        <Textarea
          id={`decline-note-${row.paymentId}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={300}
          placeholder="e.g. Nothing came in from that name. Did you use another account?"
        />
      </Field>
    </ConfirmDialog>
  )
}

/** Money paid by hand that's owed back (after a cancellation, or a payment that came in too late). */
export function RefundsToSend({ rows, showTournament }: { rows: RefundRow[]; showTournament: boolean }) {
  return (
    <section aria-labelledby="refunds-to-send-heading" className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b px-4 py-3">
        <h2 id="refunds-to-send-heading" className="flex items-center gap-2 text-sm font-medium">
          Refunds to send <Badge variant="secondary">{rows.length}</Badge>
        </h2>
        <p className="mt-0.5 text-sm text-pretty text-muted-foreground">
          Send each one back the way it was paid, then mark it sent. The player gets an email.
        </p>
      </div>
      <ul className="divide-y">
        {rows.map((row) => {
          const first = row.payer.name.split(/\s+/)[0]
          const how = row.method === "cash" ? "in cash" : `by ${METHOD_LABEL[row.method]}`
          return (
            <li key={row.refundId} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="grid min-w-0 flex-1 gap-0.5 leading-tight">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="font-medium">{row.payer.name}</span>
                  <span className="tabular-nums">{row.amount}</span>
                  <Badge variant="outline">{METHOD_LABEL[row.method]}</Badge>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[row.sentFrom ? `Paid from ${row.sentFrom}` : row.payer.email, row.reason]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {showTournament ? (
                  <p className="truncate text-xs text-muted-foreground">
                    <Link
                      href={manageTournamentPath(row.tournament.hostHandle, row.tournament.id, "registrations")}
                      className="underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {row.tournament.name}
                    </Link>
                  </p>
                ) : null}
              </div>
              <ConfirmDialog
                trigger={
                  <Button variant="outline" size="sm" className="self-start sm:self-auto">
                    <LuUndo2 data-icon="inline-start" aria-hidden /> Mark sent
                  </Button>
                }
                title={`Sent ${first}'s ${row.amount} back?`}
                description={`Only mark it once you've sent it ${how}. ${first} gets an email saying it's on its way.`}
                confirmLabel="Mark sent"
                successMessage="Refund marked sent"
                onConfirm={async () => {
                  const result = await adminMarkRefundSent({ refundId: row.refundId })
                  return result.ok ? { ok: true } : result
                }}
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
