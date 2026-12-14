"use client"

import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { joinList } from "@/lib/format"
import { METHOD_LABEL, type ManualMethod } from "@/lib/payments/manual"

/** How a paid entry can be paid: a card checkout (only the test one), and the Zelle/PayPal methods that are on. */
export type PayWithOptions = { checkout: boolean; manual: ManualMethod[] }
export type PayWith = "checkout" | "manual"

export function defaultPayWith(options: PayWithOptions): PayWith {
  return options.checkout ? "checkout" : "manual"
}

/** "Zelle, Venmo, Cash App or PayPal" */
export function manualMethodNames(methods: ManualMethod[]) {
  return joinList(
    methods.map((m) => METHOD_LABEL[m]),
    "or"
  )
}

/** Only shown when there's a choice to make: in development, where the test card checkout exists too. */
export function PayWithChoice({
  options,
  value,
  onChange,
}: {
  options: PayWithOptions
  value: PayWith
  onChange: (value: PayWith) => void
}) {
  if (!options.checkout || !options.manual.length) return null
  const choices = [
    { value: "checkout" as const, title: "Card (test checkout)", detail: "Only in development." },
    {
      value: "manual" as const,
      title: manualMethodNames(options.manual),
      detail: "Reserve your spot, then send the fee yourself.",
    },
  ]
  return (
    <Field>
      <FieldLabel>How you&apos;ll pay</FieldLabel>
      <RadioGroup
        value={value}
        onValueChange={(v) => onChange(v as PayWith)}
        className="grid gap-2 sm:grid-cols-2"
        aria-label="How you'll pay"
      >
        {choices.map((choice) => (
          <FieldLabel key={choice.value} htmlFor={`pay-with-${choice.value}`}>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>{choice.title}</FieldTitle>
                <FieldDescription>{choice.detail}</FieldDescription>
              </FieldContent>
              <RadioGroupItem value={choice.value} id={`pay-with-${choice.value}`} />
            </Field>
          </FieldLabel>
        ))}
      </RadioGroup>
    </Field>
  )
}
