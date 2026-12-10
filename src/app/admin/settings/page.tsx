import type { Metadata } from "next"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { HostingSettingsForm } from "@/components/admin/settings/hosting-settings-form"
import { PaymentSettingsForm } from "@/components/admin/settings/payment-settings-form"
import { TimezoneForm, type ZoneGroup } from "@/components/admin/settings/timezone-form"
import { FormSkeleton } from "@/components/skeletons"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getHostingSettings, getPaymentSettings } from "@/server/queries/admin-settings"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Settings" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Options for the whole community." />
      <Suspense fallback={<FormSkeleton sections={3} />}>
        <Settings />
      </Suspense>
    </>
  )
}

/** IANA zones grouped by region: "America" → "New York", "Los Angeles"... */
function zoneGroups(): ZoneGroup[] {
  const groups = new Map<string, ZoneGroup["zones"]>()
  for (const zone of Intl.supportedValuesOf("timeZone")) {
    const [region, ...rest] = zone.split("/")
    const label = rest.length ? rest.join(" / ").replaceAll("_", " ") : zone
    groups.set(region, [...(groups.get(region) ?? []), { value: zone, label }])
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([region, zones]) => ({ region, zones }))
}

async function Settings() {
  const [timezone, payments, hosting] = await Promise.all([
    getAppTimezone(),
    getPaymentSettings(),
    getHostingSettings(),
  ])
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Who can host</CardTitle>
          <CardDescription className="text-pretty">
            Who can create a host page and run tournaments on Baseline.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <HostingSettingsForm current={hosting} />
        </CardContent>
      </Card>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Ways to pay</CardTitle>
          <CardDescription className="text-pretty">
            Players send entry fees straight to you. Each spot is held until you confirm the payment arrived.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PaymentSettingsForm current={payments} />
        </CardContent>
      </Card>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Local time</CardTitle>
          <CardDescription>Where your community plays.</CardDescription>
        </CardHeader>
        <CardContent>
          <TimezoneForm key={timezone} current={timezone} groups={zoneGroups()} />
        </CardContent>
      </Card>
    </div>
  )
}
