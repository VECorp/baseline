"use client"

import { useState, useTransition } from "react"
import { LuUndo2 } from "react-icons/lu"
import { toast } from "sonner"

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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { formatMoney } from "@/lib/format"
import { METHOD_PHRASE, type PaymentMethod } from "@/lib/payments/manual"
import { adminRefundRegistration } from "@/server/actions/roster"

export function RefundDialog({
  registrationId,
  name,
  maxCents,
  coveredByCaptain,
  byHand,
}: {
  registrationId: string
  name: string
  maxCents: number
  coveredByCaptain: boolean
  /** How the spot was paid, when it was by hand (cash, Zelle, Venmo, Cash App or PayPal): you send it back yourself. */
  byHand: PaymentMethod | null
}) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState((maxCents / 100).toFixed(2))
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const cents = Math.round(Number(amount) * 100)
  const valid = Number.isFinite(cents) && cents > 0 && cents <= maxCents

  function submit() {
    setError(null)
    startTransition(async () => {
      const result = await adminRefundRegistration({ registrationId, amountCents: cents, reason: reason || undefined })
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(
        `Refunded ${formatMoney(result.data.refundedCents)} to ${name}${result.data.fullyRefunded ? ". Their spot is open again." : ""}`
      )
      setOpen(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}>
        <LuUndo2 data-icon="inline-start" aria-hidden /> Refund
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Refund {name}</DialogTitle>
          <DialogDescription>
            {byHand === "cash"
              ? `This spot was paid in cash${coveredByCaptain ? " by their captain" : ""}. Recording the refund here doesn't move money; hand the cash back yourself.`
              : byHand
                ? `This spot was paid ${METHOD_PHRASE[byHand]}${coveredByCaptain ? " by their captain" : ""}. Send the money back ${METHOD_PHRASE[byHand]} first; recording it here doesn't move money.`
                : coveredByCaptain
                  ? "Their captain paid for this spot, so the money goes back to the captain's card."
                  : "The money goes back to their original payment method."}{" "}
            A full refund frees their spot and takes them out of the bracket.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          <FormError message={error} />
          <Field>
            <FieldLabel htmlFor={`refund-${registrationId}`}>Amount</FieldLabel>
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>$</InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                id={`refund-${registrationId}`}
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0.01}
                max={maxCents / 100}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </InputGroup>
            <FieldDescription>Up to {formatMoney(maxCents)}.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`reason-${registrationId}`}>Note to the player (optional)</FieldLabel>
            <Textarea
              id={`reason-${registrationId}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={300}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={pending || !valid}>
            {pending ? <Spinner data-icon="inline-start" /> : null}
            {byHand ? "Record refund" : "Refund"} {valid ? formatMoney(cents) : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
