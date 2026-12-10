"use server"

import { refresh } from "next/cache"
import { z } from "zod"

import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { parsePaypalHandle, parseZelleRecipient } from "@/lib/payments/manual"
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

const paymentSettingsSchema = z.object({
  zelle: z.object({
    enabled: z.boolean(),
    recipient: z.string().trim().max(120),
    name: z.string().trim().max(60, "Keep it under 60 characters"),
  }),
  paypal: z.object({ enabled: z.boolean(), handle: z.string().trim().max(120) }),
})

/**
 * Where players send entry fees: Zelle (an email or U.S. mobile number) and
 * PayPal.Me. Details are kept while a way to pay is switched off.
 */
export const updatePaymentSettings = adminAction(paymentSettingsSchema, async ({ zelle, paypal }) => {
  const errors: FieldErrors = {}
  const recipient = zelle.recipient ? parseZelleRecipient(zelle.recipient) : null
  if (zelle.recipient && !recipient) errors["zelle.recipient"] = ["Enter an email or a U.S. mobile number"]
  else if (zelle.enabled && !recipient) errors["zelle.recipient"] = ["Enter where players send Zelle payments"]
  if (zelle.enabled && zelle.name.length < 2) errors["zelle.name"] = ["Enter the name Zelle shows for you"]
  const handle = paypal.handle ? parsePaypalHandle(paypal.handle) : null
  if (paypal.handle && !handle) errors["paypal.handle"] = ["Enter your PayPal.Me name (letters and numbers)"]
  else if (paypal.enabled && !handle) errors["paypal.handle"] = ["Enter your PayPal.Me name"]
  if (Object.keys(errors).length) throw new ActionError("Please fix the highlighted fields.", errors)

  const values = {
    zelleEnabled: zelle.enabled,
    zelleRecipient: recipient,
    zelleName: zelle.name || null,
    paypalEnabled: paypal.enabled,
    paypalHandle: handle,
  }
  await db
    .insert(appSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: appSettings.id, set: values })
  refresh()
  return { zelle: { ...zelle, recipient: recipient ?? "" }, paypal: { ...paypal, handle: handle ?? "" } }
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
