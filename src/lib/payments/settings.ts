// Where players send entry fees, as an admin sets it under Admin > Settings.
// Checked the same way in the form (as they type) and on the server (on save).

import { parseCashtag, parsePaypalHandle, parseVenmoHandle, parseZelleRecipient, type ManualMethod } from "./manual"

export type PaymentSettings = {
  zelle: { enabled: boolean; recipient: string; name: string }
  venmo: { enabled: boolean; handle: string }
  cashapp: { enabled: boolean; handle: string }
  paypal: { enabled: boolean; handle: string }
}

export type PaymentSettingsField =
  "zelle.recipient" | "zelle.name" | "venmo.handle" | "cashapp.handle" | "paypal.handle"

export const PAYMENT_SETTINGS_FIELDS: readonly PaymentSettingsField[] = [
  "zelle.recipient",
  "zelle.name",
  "venmo.handle",
  "cashapp.handle",
  "paypal.handle",
]

/** The saved form of a handle-based way to pay: how to read what the admin typed, and what to say when it's wrong. */
const HANDLES = {
  venmo: {
    parse: parseVenmoHandle,
    invalid: "Enter your Venmo username (5 to 30 letters, numbers, - or _)",
    missing: "Enter your Venmo username",
  },
  cashapp: {
    parse: parseCashtag,
    invalid: "Enter your $Cashtag (up to 20 letters and numbers)",
    missing: "Enter your $Cashtag",
  },
  paypal: {
    parse: parsePaypalHandle,
    invalid: "Enter your PayPal.Me name (letters and numbers)",
    missing: "Enter your PayPal.Me name",
  },
} satisfies Record<Exclude<ManualMethod, "zelle">, unknown>

/** Settings as they'll be saved (cleaned up), or the fields to fix. */
export function checkPaymentSettings(
  input: PaymentSettings
): { ok: true; value: PaymentSettings } | { ok: false; errors: Partial<Record<PaymentSettingsField, string>> } {
  const errors: Partial<Record<PaymentSettingsField, string>> = {}
  const { zelle } = input
  const recipientInput = zelle.recipient.trim()
  const recipient = recipientInput ? parseZelleRecipient(recipientInput) : null
  if (recipientInput && !recipient) errors["zelle.recipient"] = "Enter an email or a U.S. mobile number"
  else if (zelle.enabled && !recipient) errors["zelle.recipient"] = "Enter where players send Zelle payments"
  const name = zelle.name.trim()
  if (zelle.enabled && name.length < 2) errors["zelle.name"] = "Enter the name Zelle shows for you"

  const handles = {} as Record<keyof typeof HANDLES, string>
  for (const method of Object.keys(HANDLES) as (keyof typeof HANDLES)[]) {
    const { parse, invalid, missing } = HANDLES[method]
    const typed = input[method].handle.trim()
    const handle = typed ? parse(typed) : null
    if (typed && !handle) errors[`${method}.handle`] = invalid
    else if (input[method].enabled && !handle) errors[`${method}.handle`] = missing
    handles[method] = handle ?? ""
  }
  if (Object.keys(errors).length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      zelle: { enabled: zelle.enabled, recipient: recipient ?? "", name },
      venmo: { enabled: input.venmo.enabled, handle: handles.venmo },
      cashapp: { enabled: input.cashapp.enabled, handle: handles.cashapp },
      paypal: { enabled: input.paypal.enabled, handle: handles.paypal },
    },
  }
}
