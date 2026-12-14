import { sql } from "drizzle-orm"
import { boolean, check, integer, pgTable, text } from "drizzle-orm/pg-core"

import { timestamptz } from "./columns"

/** Single-row table of app-wide settings admins can change. */
export const appSettings = pgTable(
  "app_settings",
  {
    id: integer().primaryKey().default(1),
    /** IANA time zone the community plays in; all times are shown in it. */
    timezone: text().notNull().default("America/New_York"),
    /** Players can pay entry fees by Zelle, to this email or U.S. mobile number. */
    zelleEnabled: boolean().notNull().default(false),
    zelleRecipient: text(),
    /** The name Zelle shows players before they send, so they know they've got the right person. */
    zelleName: text(),
    /** Players can pay entry fees by Venmo, to this username (no @). */
    venmoEnabled: boolean().notNull().default(false),
    venmoHandle: text(),
    /** Players can pay entry fees by Cash App, to this $Cashtag (no $). */
    cashappEnabled: boolean().notNull().default(false),
    cashappHandle: text(),
    /** Players can pay entry fees through PayPal.Me (paypal.me/{paypalHandle}). */
    paypalEnabled: boolean().notNull().default(false),
    paypalHandle: text(),
    /** Anyone with a confirmed email can create a host page. Off: only admins and the hosts they set up. */
    hostingOpen: boolean().notNull().default(false),
    updatedAt: timestamptz()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check("app_settings_singleton", sql`${t.id} = 1`),
    check(
      "app_settings_zelle_check",
      sql`not ${t.zelleEnabled} or (${t.zelleRecipient} is not null and ${t.zelleName} is not null)`
    ),
    check("app_settings_venmo_check", sql`not ${t.venmoEnabled} or ${t.venmoHandle} is not null`),
    check("app_settings_cashapp_check", sql`not ${t.cashappEnabled} or ${t.cashappHandle} is not null`),
    check("app_settings_paypal_check", sql`not ${t.paypalEnabled} or ${t.paypalHandle} is not null`),
  ]
)
