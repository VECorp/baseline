"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { checkPaymentSettings } from "@/lib/payments/settings"
import { ActionError, adminAction, type FieldErrors } from "@/server/action"

const timezone = z
  .string()
  .refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "Pick a time zone from the list")

export const updateTimezone = adminAction(z.object({ timezone }), async ({ timezone }) => {
  await db
    .insert(appSettings)
    .values({ id: 1, timezone })
    .onConflictDoUpdate({ target: appSettings.id, set: { timezone } })
  refresh()
  return { timezone }
})

const handle = z.object({ enabled: z.boolean(), handle: z.string().trim().max(120) })
const paymentSettingsSchema = z.object({
  zelle: z.object({
    enabled: z.boolean(),
    recipient: z.string().trim().max(120),
    name: z.string().trim().max(60, "Keep it under 60 characters"),
  }),
  venmo: handle,
  cashapp: handle,
  paypal: handle,
})

/**
 * Where players send entry fees: Zelle (an email or U.S. mobile number), Venmo,
 * Cash App and PayPal.Me. Details are kept while a way to pay is switched off.
 */
export const updatePaymentSettings = adminAction(paymentSettingsSchema, async (input) => {
  const checked = checkPaymentSettings(input)
  if (!checked.ok) {
    const errors: FieldErrors = Object.fromEntries(
      Object.entries(checked.errors).map(([key, message]) => [key, [message]])
    )
    throw new ActionError("Please fix the highlighted fields.", errors)
  }
  const { zelle, venmo, cashapp, paypal } = checked.value
  const values = {
    zelleEnabled: zelle.enabled,
    zelleRecipient: zelle.recipient || null,
    zelleName: zelle.name || null,
    venmoEnabled: venmo.enabled,
    venmoHandle: venmo.handle || null,
    cashappEnabled: cashapp.enabled,
    cashappHandle: cashapp.handle || null,
    paypalEnabled: paypal.enabled,
    paypalHandle: paypal.handle || null,
  }
  await db
    .insert(appSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: appSettings.id, set: values })
  refresh()
  return checked.value
})

/**
 * Who can create a host page: only Baseline's admins (closed), or anyone with
 * a confirmed email (open). Hosts already set up keep their pages either way.
 */
export const updateHostingSettings = adminAction(z.object({ open: z.boolean() }), async ({ open }) => {
  await db
    .insert(appSettings)
    .values({ id: 1, hostingOpen: open })
    .onConflictDoUpdate({ target: appSettings.id, set: { hostingOpen: open } })
  refresh()
  return { open }
})
