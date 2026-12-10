import "server-only"

import { eq } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { requireAdmin } from "@/server/session"

// Settings only admins see. Kept apart from ./settings.ts, which services and
// scripts import too (and so can't depend on the request's session).

export type PaymentSettings = {
  zelle: { enabled: boolean; recipient: string; name: string }
  paypal: { enabled: boolean; handle: string }
}

/** Zelle and PayPal as saved under Admin > Settings, including details kept while a way to pay is off. */
export async function getPaymentSettings(): Promise<PaymentSettings> {
  await io()
  await requireAdmin()
  const [row] = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1)
  return {
    zelle: { enabled: row?.zelleEnabled ?? false, recipient: row?.zelleRecipient ?? "", name: row?.zelleName ?? "" },
    paypal: { enabled: row?.paypalEnabled ?? false, handle: row?.paypalHandle ?? "" },
  }
}

/** Who can create a host page: Baseline's admins only (closed), or anyone with a confirmed email (open). */
export async function getHostingSettings() {
  await io()
  await requireAdmin()
  const [row] = await db
    .select({ open: appSettings.hostingOpen })
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1)
  return { open: row?.open ?? false }
}
