import "server-only"

import { eq } from "drizzle-orm"
import { io } from "next/cache"
import { cache } from "react"

import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { loadPaymentOptions, type PaymentOptions } from "@/server/payments/options"

export const DEFAULT_TIMEZONE = "America/New_York"

/** The community's time zone; every date and time is shown in it. */
export const getAppTimezone = cache(async (): Promise<string> => {
  await io()
  const [row] = await db
    .select({ timezone: appSettings.timezone })
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1)
  return row?.timezone ?? DEFAULT_TIMEZONE
})

/** The ways players can pay entry fees right now (card checkout, Zelle, PayPal). */
export const getPaymentOptions = cache(async (): Promise<PaymentOptions> => {
  await io()
  return loadPaymentOptions()
})
