import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuPlus } from "react-icons/lu"

import { ButtonLink } from "@/components/button-link"
import { HostAvatar } from "@/components/hosts/host-avatar"
import { HostStandingBadge, VerifiedMark } from "@/components/hosts/host-standing"
import { ListPagination } from "@/components/list-pagination"
import { ListToolbar } from "@/components/list-toolbar"
import { PageHeader } from "@/components/page-header"
import { TableSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDate, pluralize } from "@/lib/format"
import { HOST_FILTERS, HOSTS_PAGE_SIZE, listHostsForAdmin, type HostFilter } from "@/server/queries/admin-hosts"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Hosts" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminHostsPage({ searchParams }: PageProps<"/admin/hosts">) {
  return (
    <>
      <PageHeader
        title="Hosts"
        description="Everyone who runs tournaments on Baseline. Open a host to verify, suspend or reinstate it."
        actions={
          <ButtonLink href="/manage/new">
            <LuPlus data-icon="inline-start" aria-hidden /> Create a host page
          </ButtonLink>
        }
      />
      <Suspense>
        <ListToolbar
          placeholder="Search name or handle"
          defaultFilter="all"
          filters={[
            { value: "all", label: "All" },
            { value: "paused", label: "Paused" },
            { value: "suspended", label: "Suspended" },
            { value: "unverified", label: "Unverified" },
          ]}
        />
      </Suspense>
      <Suspense fallback={<TableSkeleton />}>
        <HostsTable searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function HostsTable({ searchParams }: { searchParams: PageProps<"/admin/hosts">["searchParams"] }) {
  const params = await searchParams
  const q = typeof params.q === "string" ? params.q : ""
  const filter: HostFilter = HOST_FILTERS.includes(params.filter as HostFilter) ? (params.filter as HostFilter) : "all"
  const page = Math.max(1, Number(params.page) || 1)
  const [{ rows, total }, timezone] = await Promise.all([listHostsForAdmin({ q, filter, page }), getAppTimezone()])

  if (!rows.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{q ? "No hosts match" : filter === "all" ? "No hosts yet" : `No ${filter} hosts`}</EmptyTitle>
          <EmptyDescription>
            {q || filter !== "all" ? "Try a different search or filter." : "Create a host page to get started."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <>
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Host</TableHead>
              <TableHead className="hidden sm:table-cell">Tournaments</TableHead>
              <TableHead className="hidden md:table-cell">Team</TableHead>
              <TableHead className="hidden md:table-cell">Strikes</TableHead>
              <TableHead className="hidden lg:table-cell">Open reports</TableHead>
              <TableHead className="hidden lg:table-cell">Since</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((host) => (
              <TableRow key={host.id} className="relative">
                <TableCell>
                  <Link
                    href={`/admin/hosts/${host.handle}`}
                    className="flex items-center gap-3 after:absolute after:inset-0"
                  >
                    <HostAvatar host={host} />
                    <span className="grid min-w-0 leading-tight">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium">{host.name}</span>
                        {host.verified ? <VerifiedMark /> : null}
                        {host.official ? <Badge variant="secondary">Baseline&apos;s own</Badge> : null}
                        <HostStandingBadge status={host.status} />
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{host.handle}</span>
                    </span>
                  </Link>
                </TableCell>
                <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                  {host.tournaments ? `${host.upcoming} upcoming · ${host.tournaments} in all` : "None yet"}
                </TableCell>
                <TableCell className="hidden text-muted-foreground tabular-nums md:table-cell">
                  {host.official ? "Admins" : pluralize(host.team, "member")}
                </TableCell>
                <TableCell className="hidden tabular-nums md:table-cell">
                  <span className={host.activeStrikes ? "font-medium" : "text-muted-foreground"}>
                    {host.official ? "-" : host.activeStrikes}
                  </span>
                </TableCell>
                <TableCell className="hidden tabular-nums lg:table-cell">
                  <span className={host.openReports ? "font-medium" : "text-muted-foreground"}>{host.openReports}</span>
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDate(host.createdAt, timezone)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ListPagination
        page={page}
        pageSize={HOSTS_PAGE_SIZE}
        total={total}
        basePath="/admin/hosts"
        params={{ q: q || undefined, filter: filter === "all" ? undefined : filter }}
      />
    </>
  )
}
