import "server-only"

import { eq } from "drizzle-orm"
import { io } from "next/cache"

import { db } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import type { PaymentSettings } from "@/lib/payments/settings"
import { requireAdmin } from "@/server/session"

// Settings only admins see. Kept apart from ./settings.ts, which services and
// scripts import too (and so can't depend on the request's session).

export type { PaymentSettings }

/** Zelle, Venmo, Cash App and PayPal as saved under Admin > Settings, including details kept while a way to pay is off. */
export async function getPaymentSettings(): Promise<PaymentSettings> {
  await io()
  await requireAdmin()
  const [row] = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1)
  return {
    zelle: { enabled: row?.zelleEnabled ?? false, recipient: row?.zelleRecipient ?? "", name: row?.zelleName ?? "" },
    venmo: { enabled: row?.venmoEnabled ?? false, handle: row?.venmoHandle ?? "" },
    cashapp: { enabled: row?.cashappEnabled ?? false, handle: row?.cashappHandle ?? "" },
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
