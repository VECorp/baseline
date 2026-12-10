"use client"

import { useState, useTransition, type ReactNode } from "react"
import { toast } from "sonner"

import { FormError } from "@/components/forms/form-status"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { parsePaypalHandle, parseZelleRecipient } from "@/lib/payments/manual"
import { cn } from "@/lib/utils"
import { updatePaymentSettings } from "@/server/actions/settings"
import type { FieldErrors } from "@/server/errors"
import type { PaymentSettings } from "@/server/queries/admin-settings"

type Errors = Partial<Record<"zelle.recipient" | "zelle.name" | "paypal.handle", string>>

function validate({ zelle, paypal }: PaymentSettings): Errors {
  const errors: Errors = {}
  const recipient = zelle.recipient.trim()
  if (recipient && !parseZelleRecipient(recipient)) errors["zelle.recipient"] = "Enter an email or a U.S. mobile number"
  else if (zelle.enabled && !recipient) errors["zelle.recipient"] = "Enter where players send Zelle payments"
  if (zelle.enabled && zelle.name.trim().length < 2) errors["zelle.name"] = "Enter the name Zelle shows for you"
  const handle = paypal.handle.trim()
  if (handle && !parsePaypalHandle(handle)) errors["paypal.handle"] = "Enter your PayPal.Me name (letters and numbers)"
  else if (paypal.enabled && !handle) errors["paypal.handle"] = "Enter your PayPal.Me name"
  return errors
}

function fromServer(fieldErrors: FieldErrors | undefined): Errors {
  const errors: Errors = {}
  for (const key of ["zelle.recipient", "zelle.name", "paypal.handle"] as const) {
    const message = fieldErrors?.[key]?.[0]
    if (message) errors[key] = message
  }
  return errors
}

/** Where players send entry fees: Zelle and PayPal.Me, each switched on or off. */
export function PaymentSettingsForm({ current }: { current: PaymentSettings }) {
  const [settings, setSettings] = useState(current)
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const { zelle, paypal } = settings
  const changed = JSON.stringify(settings) !== JSON.stringify(current)

  function update(next: PaymentSettings) {
    setSettings(next)
    // A field's error clears once it's fixed.
    const now = validate(next)
    setErrors((before) => Object.fromEntries(Object.entries(before).filter(([key]) => key in now)) as Errors)
  }

  function save() {
    setError(null)
    const found = validate(settings)
    setErrors(found)
    const first = Object.keys(found)[0]
    if (first) {
      document.getElementById(first.replace(".", "-"))?.focus()
      return
    }
    startTransition(async () => {
      const result = await updatePaymentSettings(settings)
      if (!result.ok) {
        setError(result.error)
        setErrors(fromServer(result.fieldErrors))
        return
      }
      setSettings(result.data)
      const on = [result.data.zelle.enabled && "Zelle", result.data.paypal.enabled && "PayPal"].filter(Boolean)
      toast.success(on.length ? `Players can pay by ${on.join(" and ")}` : "Zelle and PayPal are off")
    })
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      noValidate
    >
      <FormError message={error} />
      <MethodSection
        title="Zelle"
        description="Players send the fee from their bank's app."
        enabled={zelle.enabled}
        onEnabledChange={(enabled) => update({ ...settings, zelle: { ...zelle, enabled } })}
      >
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors["zelle.recipient"])}>
            <FieldLabel htmlFor="zelle-recipient">Email or U.S. mobile number</FieldLabel>
            <Input
              id="zelle-recipient"
              value={zelle.recipient}
              onChange={(e) => update({ ...settings, zelle: { ...zelle, recipient: e.target.value } })}
              placeholder="pay@example.com"
              autoComplete="off"
              aria-invalid={Boolean(errors["zelle.recipient"])}
            />
            <FieldDescription>The one your Zelle is set up with.</FieldDescription>
            <FieldError>{errors["zelle.recipient"]}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors["zelle.name"])}>
            <FieldLabel htmlFor="zelle-name">Name shown in Zelle</FieldLabel>
            <Input
              id="zelle-name"
              value={zelle.name}
              onChange={(e) => update({ ...settings, zelle: { ...zelle, name: e.target.value } })}
              placeholder="e.g. Baseline LLC"
              maxLength={60}
              autoComplete="off"
              aria-invalid={Boolean(errors["zelle.name"])}
            />
            <FieldDescription>Players see it before they send, so they know it&apos;s you.</FieldDescription>
            <FieldError>{errors["zelle.name"]}</FieldError>
          </Field>
        </FieldGroup>
      </MethodSection>

      <MethodSection
        title="PayPal"
        description="Players open your PayPal.Me link with the fee filled in."
        enabled={paypal.enabled}
        onEnabledChange={(enabled) => update({ ...settings, paypal: { ...paypal, enabled } })}
      >
        <Field data-invalid={Boolean(errors["paypal.handle"])} className="sm:max-w-sm">
          <FieldLabel htmlFor="paypal-handle">PayPal.Me name</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>paypal.me/</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="paypal-handle"
              value={paypal.handle}
              onChange={(e) => update({ ...settings, paypal: { ...paypal, handle: e.target.value } })}
              placeholder="yourname"
              autoComplete="off"
              aria-invalid={Boolean(errors["paypal.handle"])}
            />
          </InputGroup>
          <FieldDescription>You can paste your whole PayPal.Me link.</FieldDescription>
          <FieldError>{errors["paypal.handle"]}</FieldError>
        </Field>
      </MethodSection>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-pretty text-muted-foreground">
          {zelle.enabled || paypal.enabled
            ? "You confirm each payment under Payments before the player is registered."
            : "With both off, tournaments can't charge an entry fee."}
        </p>
        <Button type="submit" disabled={pending || !changed} className="self-start sm:self-auto">
          {pending ? <Spinner data-icon="inline-start" /> : null}
          Save
        </Button>
      </div>
    </form>
  )
}

function MethodSection({
  title,
  description,
  enabled,
  onEnabledChange,
  children,
}: {
  title: string
  description: string
  enabled: boolean
  onEnabledChange: (enabled: boolean) => void
  children: ReactNode
}) {
  const id = `${title.toLowerCase()}-enabled`
  return (
    <div className={cn("flex flex-col gap-4 rounded-xl border p-4 transition-colors", enabled && "border-primary/50")}>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={id}>{title}</FieldLabel>
          <FieldDescription>{description}</FieldDescription>
        </FieldContent>
        <Switch id={id} checked={enabled} onCheckedChange={onEnabledChange} />
      </Field>
      {children}
    </div>
  )
}
