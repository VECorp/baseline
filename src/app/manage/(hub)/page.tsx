import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuChevronRight, LuPlus, LuUsers } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { HostStandingBadge } from "@/components/hosts/host-standing"
import { TeamInviteCard } from "@/components/manage/team-invite-card"
import { PageHeader } from "@/components/page-header"
import { CardGridSkeleton } from "@/components/skeletons"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { ROLE_LABEL } from "@/lib/hosts/input"
import { manageHostPath } from "@/lib/hosts/paths"
import { canCreateHost } from "@/server/authz"
import { getOfficialHost, listMyHosts, listMyTeamInvites, type MyHost } from "@/server/queries/hosts"
import { requireUser, type SessionUser } from "@/server/session"
import { hasConfirmedEmail } from "@/server/confirm-email"

export const metadata: Metadata = { title: "Host workspace" }

export default function ManageHubPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 md:py-12">
      <Suspense fallback={<CardGridSkeleton count={3} itemClassName="h-20" />}>
        <Hub />
      </Suspense>
    </div>
  )
}

async function Hub() {
  const user = await requireUser("/manage")
  const [hosts, invites, official, canCreate] = await Promise.all([
    listMyHosts(user.id),
    listMyTeamInvites(user.id),
    user.role === "admin" ? getOfficialHost() : null,
    canCreateHost(user),
  ])
  const create = canCreate ? (
    <ButtonLink href="/manage/new">
      <LuPlus data-icon="inline-start" aria-hidden /> Create a host page
    </ButtonLink>
  ) : null

  return (
    <>
      <PageHeader
        title="Host workspace"
        description="Run tournaments for your community: brackets, results, prizes and your team."
        actions={create}
      />
      <div className="flex flex-col gap-8">
        {invites.length ? (
          <section className="flex flex-col gap-3">
            <h2 id="invites-heading" className="section-title text-2xl">
              Invites
            </h2>
            <ul aria-labelledby="invites-heading" className="flex flex-col gap-3">
              {invites.map((invite) => (
                <li key={invite.host.id}>
                  <TeamInviteCard host={invite.host} role={invite.role} invitedBy={invite.invitedBy} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="hosts-heading" className="flex flex-col gap-3">
          <h2 id="hosts-heading" className="section-title text-2xl">
            Your hosts
          </h2>
          {hosts.length || official ? (
            <ul className="grid gap-3 sm:grid-cols-2">
              {official ? (
                <HostRow
                  host={{ ...official, avatarUrl: null, official: true }}
                  detail="Baseline's own tournaments. Admins run them."
                />
              ) : null}
              {hosts.map((host) => (
                <HostRow
                  key={host.id}
                  host={host}
                  detail={
                    host.status === "suspended"
                      ? `${ROLE_LABEL[host.role]} · Baseline is running its tournaments for now`
                      : ROLE_LABEL[host.role]
                  }
                  status={host.status}
                  // A suspended host's team can't open its workspace; admins still can.
                  open={host.status !== "suspended" || user.role === "admin"}
                />
              ))}
            </ul>
          ) : (
            <NoHosts user={user} canCreate={canCreate} />
          )}
        </section>
      </div>
    </>
  )
}

function HostRow({
  host,
  detail,
  status = "active",
  open = true,
}: {
  host: Pick<MyHost, "handle" | "name" | "avatarUrl"> & { official?: boolean }
  detail: string
  status?: MyHost["status"]
  /** Whether the row opens the host's workspace. */
  open?: boolean
}) {
  const body = (
    <>
      <HostAvatar host={host} size="md" />
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="truncate font-medium">{host.name}</span>
        <span className="truncate text-sm text-muted-foreground">{detail}</span>
      </span>
      <HostStandingBadge status={status} />
      {open ? <LuChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
    </>
  )
  return (
    <li>
      {!open ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed bg-muted/30 p-3">{body}</div>
      ) : (
        <Link
          href={manageHostPath(host.handle)}
          className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {body}
        </Link>
      )}
    </li>
  )
}

function NoHosts({ user, canCreate }: { user: SessionUser; canCreate: boolean }) {
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <LuUsers aria-hidden />
        </EmptyMedia>
        <EmptyTitle>You&apos;re not on a host&apos;s team yet</EmptyTitle>
        <EmptyDescription>
          {canCreate
            ? "Create a host page to run your own tournaments, or ask a host to add you to their team."
            : hasConfirmedEmail(user)
              ? "Hosting is invite-only for now. When a host adds you to their team, you'll find it here."
              : "Confirm your email address first. Then, when a host adds you to their team, you'll find it here."}
        </EmptyDescription>
      </EmptyHeader>
      {canCreate ? (
        <EmptyContent>
          <ButtonLink href="/manage/new">
            <LuPlus data-icon="inline-start" aria-hidden /> Create a host page
          </ButtonLink>
        </EmptyContent>
      ) : null}
    </Empty>
  )
}
