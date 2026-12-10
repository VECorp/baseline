import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { HostImages } from "@/components/manage/host-images"
import { HostPageForm } from "@/components/manage/host-page-form"
import { PageHeader } from "@/components/page-header"
import { FormSkeleton } from "@/components/skeletons"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireManagedHost } from "@/server/authz"
import { getHostProfile } from "@/server/queries/hosts"

export const metadata: Metadata = { title: "Host page" }
// Everyone but the host's owners (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function HostSettingsPage({ params }: PageProps<"/manage/[host]/settings">) {
  return (
    <>
      <PageHeader title="Host page" description="How players see you on Baseline." />
      <Suspense fallback={<FormSkeleton sections={2} />}>
        <HostSettings params={params} />
      </Suspense>
    </>
  )
}

async function HostSettings({ params }: { params: PageProps<"/manage/[host]/settings">["params"] }) {
  const { host: handle } = await params
  const managed = await requireManagedHost(handle, "own")
  const host = await getHostProfile(managed)
  if (!host) notFound()
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <HostPageForm
            hostId={host.id}
            handle={host.handle}
            defaultValues={{ name: host.name, bio: host.bio ?? "" }}
          />
        </CardContent>
      </Card>
      <Card className="[--card-spacing:--spacing(5)]">
        <CardHeader>
          <CardTitle className="text-base font-semibold">Images</CardTitle>
          <CardDescription>Saved as soon as you pick them.</CardDescription>
        </CardHeader>
        <CardContent>
          <HostImages hostId={host.id} avatarUrl={host.avatarUrl} bannerUrl={host.bannerUrl} />
        </CardContent>
      </Card>
    </div>
  )
}
