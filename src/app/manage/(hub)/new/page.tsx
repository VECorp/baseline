import type { Metadata } from "next"
import { Suspense } from "react"
import { LuLock } from "react-icons/lu"

import { NewHostForm } from "@/components/manage/new-host-form"
import { PageHeader } from "@/components/page-header"
import { FormSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { canCreateHost } from "@/server/authz"
import { CONFIRM_EMAIL_FIRST, hasConfirmedEmail } from "@/server/confirm-email"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "New host page" }

export default function NewHostPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 md:py-12">
      <PageHeader
        back={{ href: "/manage", label: "Host workspace" }}
        title="New host page"
        description="A host runs tournaments on Baseline, with a public page and a team behind it."
      />
      <Suspense fallback={<FormSkeleton sections={1} />}>
        <NewHost />
      </Suspense>
    </div>
  )
}

async function NewHost() {
  const user = await requireUser("/manage/new")
  if (!(await canCreateHost(user))) {
    return (
      <Alert>
        <LuLock aria-hidden />
        <AlertTitle>Hosting is invite-only for now</AlertTitle>
        <AlertDescription>
          {hasConfirmedEmail(user)
            ? "Baseline sets up new hosts while it gets going. If a host adds you to their team, you'll find it in your host workspace."
            : CONFIRM_EMAIL_FIRST}
        </AlertDescription>
      </Alert>
    )
  }
  return <NewHostForm />
}
