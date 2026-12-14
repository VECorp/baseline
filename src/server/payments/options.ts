import "server-only"

import { eq } from "drizzle-orm"

import { db, type Executor } from "@/lib/db"
import { appSettings } from "@/lib/db/schema"
import { manualMethodsOf, type ManualPaymentDetails } from "@/lib/payments/manual"
import { checkoutEnabled, testCheckout } from "./provider"

/** The ways players can pay entry fees right now. */
export type PaymentOptions = {
  /** A card checkout: Stripe, or the test one in development and tests. */
  checkout: boolean
  /** The checkout is the local test one, not real card payments. */
  testCheckout: boolean
  /** Zelle, Venmo, Cash App and PayPal, set up under Admin > Settings: players send the money, an admin confirms it. */
  manual: ManualPaymentDetails
}

export async function loadPaymentOptions(tx: Executor = db): Promise<PaymentOptions> {
  const [row] = await tx
    .select({
      zelleEnabled: appSettings.zelleEnabled,
      zelleRecipient: appSettings.zelleRecipient,
      zelleName: appSettings.zelleName,
      venmoEnabled: appSettings.venmoEnabled,
      venmoHandle: appSettings.venmoHandle,
      cashappEnabled: appSettings.cashappEnabled,
      cashappHandle: appSettings.cashappHandle,
      paypalEnabled: appSettings.paypalEnabled,
      paypalHandle: appSettings.paypalHandle,
    })
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1)
  return {
    checkout: checkoutEnabled(),
    testCheckout: testCheckout(),
    manual: {
      zelle:
        row?.zelleEnabled && row.zelleRecipient && row.zelleName
          ? { recipient: row.zelleRecipient, name: row.zelleName }
          : null,
      venmo: row?.venmoEnabled && row.venmoHandle ? { handle: row.venmoHandle } : null,
      cashapp: row?.cashappEnabled && row.cashappHandle ? { handle: row.cashappHandle } : null,
      paypal: row?.paypalEnabled && row.paypalHandle ? { handle: row.paypalHandle } : null,
    },
  }
}

/** Whether tournaments can charge an entry fee: some way to pay is on. */
export function takesEntryFees(options: PaymentOptions) {
  return options.checkout || manualMethodsOf(options.manual).length > 0
}
