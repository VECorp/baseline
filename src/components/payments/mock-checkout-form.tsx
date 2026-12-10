"use client"

import { useState, useTransition } from "react"
import { LuCreditCard, LuLock } from "react-icons/lu"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { mockCancel, mockPay } from "@/server/actions/mock-checkout"

export function MockCheckoutForm({ sessionId, email, amount }: { sessionId: string; email: string; amount: string }) {
  const [pending, startTransition] = useTransition()
  const [declined, setDeclined] = useState(false)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setDeclined(false)
        startTransition(() => mockPay(sessionId))
      }}
    >
      <FieldGroup className="gap-4">
        <h1 className="text-lg font-semibold">Pay with card</h1>
        <Field>
          <FieldLabel htmlFor="mock-email">Email</FieldLabel>
          <Input id="mock-email" value={email} readOnly />
        </Field>
        <Field>
          <FieldLabel htmlFor="mock-card">Card information</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <LuCreditCard aria-hidden />
            </InputGroupAddon>
            <InputGroupInput id="mock-card" defaultValue="4242 4242 4242 4242" inputMode="numeric" />
          </InputGroup>
          <div className="grid grid-cols-2 gap-2">
            <Input defaultValue="12 / 34" aria-label="Expiry" />
            <Input defaultValue="123" aria-label="CVC" inputMode="numeric" />
          </div>
        </Field>
        {declined ? <FormError message="Your card was declined. (Simulated: try paying again.)" /> : null}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Spinner data-icon="inline-start" /> : <LuLock data-icon="inline-start" aria-hidden />}
          Pay {amount}
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => setDeclined(true)}
            disabled={pending}
          >
            Simulate a declined card
          </button>
          <button
            type="button"
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => startTransition(() => mockCancel(sessionId))}
            disabled={pending}
          >
            Cancel
          </button>
        </div>
      </FieldGroup>
    </form>
  )
}
