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
import { methodList, type ManualMethod } from "@/lib/payments/manual"
import {
  checkPaymentSettings,
  PAYMENT_SETTINGS_FIELDS,
  type PaymentSettings,
  type PaymentSettingsField,
} from "@/lib/payments/settings"
import { cn } from "@/lib/utils"
import { updatePaymentSettings } from "@/server/actions/settings"
import type { FieldErrors } from "@/server/errors"

type Errors = Partial<Record<PaymentSettingsField, string>>
type HandleMethod = Exclude<ManualMethod, "zelle">

function validate(settings: PaymentSettings): Errors {
  const checked = checkPaymentSettings(settings)
  return checked.ok ? {} : checked.errors
}

function fromServer(fieldErrors: FieldErrors | undefined): Errors {
  const errors: Errors = {}
  for (const key of PAYMENT_SETTINGS_FIELDS) {
    const message = fieldErrors?.[key]?.[0]
    if (message) errors[key] = message
  }
  return errors
}

/** The handle-based ways to pay: what the field is called and what goes in front of it. */
const HANDLE_METHODS: {
  method: HandleMethod
  title: string
  description: string
  label: string
  prefix: string
  placeholder: string
  hint: string
}[] = [
  {
    method: "venmo",
    title: "Venmo",
    description: "Players open Venmo with the fee and the memo filled in.",
    label: "Venmo username",
    prefix: "@",
    placeholder: "your-name",
    hint: "You can paste your Venmo profile link.",
  },
  {
    method: "cashapp",
    title: "Cash App",
    description: "Players open Cash App with the fee filled in.",
    label: "$Cashtag",
    prefix: "$",
    placeholder: "YourName",
    hint: "You can paste your cash.app link.",
  },
  {
    method: "paypal",
    title: "PayPal",
    description: "Players open your PayPal.Me link with the fee filled in.",
    label: "PayPal.Me name",
    prefix: "paypal.me/",
    placeholder: "yourname",
    hint: "You can paste your whole PayPal.Me link.",
  },
]

/** Where players send entry fees: Zelle, Venmo, Cash App and PayPal.Me, each switched on or off. */
export function PaymentSettingsForm({ current }: { current: PaymentSettings }) {
  const [settings, setSettings] = useState(current)
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const { zelle } = settings
  const changed = JSON.stringify(settings) !== JSON.stringify(current)
  const anyOn = zelle.enabled || HANDLE_METHODS.some(({ method }) => settings[method].enabled)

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
      const on = (["zelle", "venmo", "cashapp", "paypal"] as const).filter((m) => result.data[m].enabled)
      toast.success(on.length ? `Players can pay by ${methodList(on)}` : "Paying entry fees by hand is off")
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
        id="zelle"
        title="Zelle"
        description="Players send the fee from their bank's app, with the tournament and their code in the memo."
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

      {HANDLE_METHODS.map(({ method, title, description, label, prefix, placeholder, hint }) => {
        const value = settings[method]
        const key = `${method}.handle` as const
        return (
          <MethodSection
            key={method}
            id={method}
            title={title}
            description={description}
            enabled={value.enabled}
            onEnabledChange={(enabled) => update({ ...settings, [method]: { ...value, enabled } })}
          >
            <Field data-invalid={Boolean(errors[key])} className="sm:max-w-sm">
              <FieldLabel htmlFor={`${method}-handle`}>{label}</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>{prefix}</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id={`${method}-handle`}
                  value={value.handle}
                  onChange={(e) => update({ ...settings, [method]: { ...value, handle: e.target.value } })}
                  placeholder={placeholder}
                  autoComplete="off"
                  aria-invalid={Boolean(errors[key])}
                />
              </InputGroup>
              <FieldDescription>{hint}</FieldDescription>
              <FieldError>{errors[key]}</FieldError>
            </Field>
          </MethodSection>
        )
      })}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-pretty text-muted-foreground">
          {anyOn
            ? "You confirm each payment under Payments before the player is entered in the bracket."
            : "With all of them off, tournaments can't charge an entry fee."}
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
  id,
  title,
  description,
  enabled,
  onEnabledChange,
  children,
}: {
  id: string
  title: string
  description: string
  enabled: boolean
  onEnabledChange: (enabled: boolean) => void
  children: ReactNode
}) {
  return (
    <div className={cn("flex flex-col gap-4 rounded-xl border p-4 transition-colors", enabled && "border-primary/50")}>
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={`${id}-enabled`}>{title}</FieldLabel>
          <FieldDescription>{description}</FieldDescription>
        </FieldContent>
        <Switch id={`${id}-enabled`} checked={enabled} onCheckedChange={onEnabledChange} />
      </Field>
      {children}
    </div>
  )
}
