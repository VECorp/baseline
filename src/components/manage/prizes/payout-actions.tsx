"use client"

import { useState, useTransition, type ReactElement, type ReactNode } from "react"
import { LuCheck, LuScale } from "react-icons/lu"
import { toast } from "sonner"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { formatMoney, formatPlacement } from "@/lib/format"
import { payPayout, settlePayout, unpayPayout } from "@/server/actions/payouts"
import type { AdminPayoutRow } from "@/server/queries/payouts"

function NoteDialog({
  trigger,
  title,
  description,
  label,
  placeholder,
  hint,
  required,
  confirmLabel,
  onSubmit,
}: {
  trigger: ReactElement
  title: string
  description: ReactNode
  label: string
  placeholder: string
  hint: string
  required: boolean
  confirmLabel: string
  onSubmit: (note: string) => Promise<{ ok: true } | { ok: false; error: string }>
}) {
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        if (next) {
          setNote("")
          setError(null)
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            setError(null)
            startTransition(async () => {
              const result = await onSubmit(note)
              if (!result.ok) return setError(result.error)
              setOpen(false)
            })
          }}
        >
          <FormError message={error} />
          <Field>
            <FieldLabel htmlFor="payout-note">{label}</FieldLabel>
            <Input
              id="payout-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={placeholder}
              maxLength={200}
              required={required}
              autoFocus
            />
            <FieldDescription>{hint}</FieldDescription>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || (required && note.trim().length < 3)}>
              {pending ? <Spinner data-icon="inline-start" /> : null}
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function MarkPaidButton({ row }: { row: AdminPayoutRow }) {
  return (
    <NoteDialog
      trigger={
        <Button variant="outline" size="sm">
          <LuCheck data-icon="inline-start" aria-hidden /> Mark paid
        </Button>
      }
      title={`Pay ${row.entryName} ${formatMoney(row.amountCents)}`}
      description="Record that the prize was handed over. Baseline doesn't move this money; pay it however you normally do."
      label="How was it paid? (optional)"
      placeholder="PayPal @name, Venmo @name..."
      hint="Shown on this page so other admins know."
      required={false}
      confirmLabel="Mark paid"
      onSubmit={async (note) => {
        const result = await payPayout({ payoutId: row.id, note })
        if (result.ok) toast.success(`Marked ${formatMoney(row.amountCents)} to ${row.entryName} as paid`)
        return result.ok ? { ok: true } : result
      }}
    />
  )
}

export function UndoPaidButton({ row }: { row: AdminPayoutRow }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          Undo
        </Button>
      }
      title="Mark as not paid?"
      description={`${row.entryName}'s ${formatMoney(row.amountCents)} goes back to the list of payouts to make.`}
      confirmLabel="Mark unpaid"
      onConfirm={() => unpayPayout({ payoutId: row.id })}
      successMessage="Marked as not paid"
    />
  )
}

export function SettleButton({ row }: { row: AdminPayoutRow }) {
  const now = row.current
  const difference = now ? now.cents - row.amountCents : -row.amountCents
  return (
    <NoteDialog
      trigger={
        <Button variant="outline" size="sm">
          <LuScale data-icon="inline-start" aria-hidden /> Settle
        </Button>
      }
      title={`Settle ${row.entryName}'s payout`}
      description={
        <>
          A result changed after you paid {formatMoney(row.amountCents)} for{" "}
          {formatPlacement(row.placeFrom, row.placeTo)}.{" "}
          {now
            ? `They now finish ${formatPlacement(now.placeFrom, now.placeTo)}, worth ${formatMoney(now.cents)}`
            : "They no longer finish in the money"}
          {difference > 0
            ? `, so they're owed ${formatMoney(difference)} more.`
            : difference < 0
              ? `, so ${formatMoney(-difference)} was overpaid.`
              : "."}
        </>
      }
      label="How did you settle it?"
      placeholder={difference > 0 ? "Paid the extra by Venmo" : "They paid it back / we let it go"}
      hint="Settling records the payout as the standings now say."
      required
      confirmLabel="Settle"
      onSubmit={async (note) => {
        const result = await settlePayout({ payoutId: row.id, note })
        if (result.ok) toast.success("Payout settled")
        return result.ok ? { ok: true } : result
      }}
    />
  )
}
