import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuBan, LuExternalLink, LuMail, LuPhone } from "react-icons/lu"

import { PageHeader } from "@/components/page-header"
import { BanActions } from "@/components/admin/users/ban-actions"
import { BanHistory } from "@/components/admin/users/ban-history"
import { ApprovalActions } from "@/components/admin/users/approval-actions"
import { RoleSwitch } from "@/components/admin/users/role-switch"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { RankPanel, UserProfilePanel } from "@/components/admin/users/user-admin-panel"
import { ButtonLink } from "@/components/button-link"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { HostStandingBadge } from "@/components/hosts/host-standing"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { FormSkeleton, HeaderSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { formatDate, formatDateTime } from "@/lib/format"
import { isBanned } from "@/lib/players/ban"
import { isAdminRole, roleBadge } from "@/lib/roles"
import { ROLE_LABEL } from "@/lib/hosts/input"
import { getBanHistory, getUserForAdmin } from "@/server/queries/admin-users"
import { getAppTimezone } from "@/server/queries/settings"
import { getCurrentUser } from "@/server/session"

export const metadata: Metadata = { title: "Player" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminUserPage({ params }: PageProps<"/admin/users/[userId]">) {
  return (
    <Suspense
      fallback={
        <>
          <HeaderSkeleton />
          <FormSkeleton sections={2} />
        </>
      }
    >
      <AdminUser params={params} />
    </Suspense>
  )
}

async function AdminUser({ params }: { params: PageProps<"/admin/users/[userId]">["params"] }) {
  const { userId } = await params
  const [data, timezone, current, banHistory] = await Promise.all([
    getUserForAdmin(userId),
    getAppTimezone(),
    getCurrentUser(),
    getBanHistory(userId),
  ])
  if (!data) notFound()
  const { account, profile, game, ranks, hosts } = data
  const name = profile?.fullName ?? account.name
  const banned = isBanned(account)
  // The super admin bans and names admins; never themselves or another super admin.
  const canModerate = Boolean(current?.superAdmin && current.id !== account.id && account.role !== "superadmin")

  return (
    <>
      <PageHeader
        back={{ href: "/admin/users", label: "Players" }}
        title={
          <span className="flex items-center gap-3">
            <PlayerAvatar name={name} photoUrl={profile?.photoUrl ?? null} className="size-11" />
            <span className="flex flex-wrap items-center gap-2">
              {name}
              {roleBadge(account.role) ? <Badge variant="secondary">{roleBadge(account.role)}</Badge> : null}
              {banned ? <Badge variant="destructive">Banned</Badge> : null}
              {!profile?.completedAt ? (
                <Badge variant="outline" className="text-muted-foreground">
                  Profile incomplete
                </Badge>
              ) : !profile.approvedAt ? (
                <Badge>Waiting for approval</Badge>
              ) : null}
            </span>
          </span>
        }
        description={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5">
              <LuMail className="size-3.5" aria-hidden /> {account.email}
              {account.emailVerified ? "" : " (unconfirmed)"}
            </span>
            {profile?.phone ? (
              <span className="flex items-center gap-1.5">
                <LuPhone className="size-3.5" aria-hidden /> {profile.phone}
              </span>
            ) : null}
            <span>Joined {formatDate(account.createdAt, timezone)}</span>
          </span>
        }
        actions={
          <>
            {profile?.completedAt ? (
              <ApprovalActions userId={account.id} name={name} approved={profile.approvedAt !== null} />
            ) : null}
            {profile?.completedAt && profile.approvedAt ? (
              <ButtonLink href={`/players/${profile.handle}`} variant="outline">
                <LuExternalLink data-icon="inline-start" aria-hidden /> Public profile
              </ButtonLink>
            ) : null}
            {canModerate ? (
              <>
                <RoleSwitch userId={account.id} name={name} isAdmin={isAdminRole(account.role)} />
                <BanActions userId={account.id} name={name} banned={banned} />
              </>
            ) : null}
          </>
        }
      />
      {banned ? (
        <Alert variant="destructive" className="mb-5">
          <LuBan aria-hidden />
          <AlertTitle>
            {account.banExpires
              ? `Banned until ${formatDateTime(account.banExpires, timezone)}`
              : "Banned until lifted"}
          </AlertTitle>
          <AlertDescription>{account.banReason ?? "No reason given."}</AlertDescription>
        </Alert>
      ) : null}
      {profile ? (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <UserProfilePanel
            userId={account.id}
            name={name}
            photoUrl={profile.photoUrl}
            basics={{
              fullName: profile.fullName,
              handle: profile.handle,
              birthDate: profile.birthDate,
              phone: profile.phone ?? "",
              hometown: profile.hometown ?? "",
            }}
          />
          <RankPanel userId={account.id} game={game} ranks={ranks} />
        </div>
      ) : (
        <p className="rounded-xl border p-5 text-sm text-muted-foreground">
          This person has an account but hasn&apos;t started their player profile yet.
        </p>
      )}
      {banHistory.length ? (
        <BanHistory
          bans={banHistory}
          name={name}
          timezone={timezone}
          canDecide={Boolean(current?.superAdmin)}
          now={new Date()}
        />
      ) : null}
      {hosts.length ? (
        <section aria-labelledby="hosts-heading" className="mt-5 rounded-xl border bg-card p-5">
          <h2 id="hosts-heading" className="text-base font-semibold">
            Hosts
          </h2>
          <ul className="mt-3 flex flex-col divide-y">
            {hosts.map((host) => (
              <li key={host.handle}>
                <Link
                  href={`/admin/hosts/${host.handle}`}
                  className="flex items-center gap-3 py-2.5 text-sm transition-colors hover:text-foreground/80"
                >
                  <HostAvatar host={host} />
                  <span className="min-w-0 flex-1 truncate font-medium">{host.name}</span>
                  <HostStandingBadge status={host.status} />
                  <span className="text-muted-foreground">
                    {ROLE_LABEL[host.role]}
                    {host.acceptedAt ? "" : " (invited)"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
