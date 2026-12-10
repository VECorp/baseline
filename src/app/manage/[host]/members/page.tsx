import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"

import { InviteMemberDialog } from "@/components/manage/team/invite-member-dialog"
import { TeamList } from "@/components/manage/team/team-list"
import { PageHeader } from "@/components/page-header"
import { TableSkeleton } from "@/components/skeletons"
import { formatDate } from "@/lib/format"
import { HOST_ROLES, ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/hosts/input"
import { requireManagedHost, roleAllows } from "@/server/authz"
import { listHostTeam } from "@/server/queries/hosts"
import { getAppTimezone } from "@/server/queries/settings"
import { getCurrentUser } from "@/server/session"

export const metadata: Metadata = { title: "Team" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function TeamPage({ params }: PageProps<"/manage/[host]/members">) {
  return (
    <Suspense fallback={<TableSkeleton rows={4} />}>
      <Team params={params} />
    </Suspense>
  )
}

async function Team({ params }: { params: PageProps<"/manage/[host]/members">["params"] }) {
  const { host: handle } = await params
  const host = await requireManagedHost(handle, "view")
  // Admins run Baseline's own host through their role: it has no team.
  if (host.official) notFound()
  const [team, timezone, user] = await Promise.all([listHostTeam(host), getAppTimezone(), getCurrentUser()])
  const canManage = roleAllows(host.access, "own")

  return (
    <>
      <PageHeader
        title="Team"
        description={`Who runs tournaments for ${host.name}.`}
        actions={canManage ? <InviteMemberDialog hostId={host.id} hostName={host.name} /> : null}
      />
      <div className="flex flex-col gap-6">
        <TeamList
          hostId={host.id}
          hostName={host.name}
          me={user?.id ?? ""}
          canManage={canManage}
          rows={team.map((m) => ({
            userId: m.userId,
            name: m.name,
            handle: m.handle,
            photoUrl: m.photoUrl,
            role: m.role,
            pending: m.acceptedAt === null,
            since: m.acceptedAt
              ? `Joined ${formatDate(m.acceptedAt, timezone)}`
              : `Invited ${formatDate(m.invitedAt, timezone)}`,
          }))}
        />
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          {HOST_ROLES.map((role) => (
            <div key={role} className="rounded-xl border p-4">
              <dt className="font-medium">{ROLE_LABEL[role]}</dt>
              <dd className="mt-1 text-muted-foreground">{ROLE_DESCRIPTION[role]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  )
}
