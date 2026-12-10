import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { ListPagination } from "@/components/list-pagination"
import { ListToolbar } from "@/components/list-toolbar"
import { PageHeader } from "@/components/page-header"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { TableSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDate } from "@/lib/format"
import { roleBadge } from "@/lib/roles"
import { listUsersForAdmin, USER_FILTERS, USERS_PAGE_SIZE, type UserFilter } from "@/server/queries/admin-users"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Players" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <>
      <PageHeader
        title="Players"
        description="Everyone with a Baseline account. Approve new players here, or open a player to view or correct their profile."
      />
      <Suspense>
        <ListToolbar
          placeholder="Search name, email or handle"
          defaultFilter="all"
          filters={[
            { value: "all", label: "All" },
            { value: "pending", label: "Waiting for approval" },
            { value: "admins", label: "Admins" },
            { value: "incomplete", label: "Incomplete" },
            { value: "banned", label: "Banned" },
            { value: "appeals", label: "Appeals" },
          ]}
        />
      </Suspense>
      <Suspense fallback={<TableSkeleton />}>
        <UsersTable searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function UsersTable({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const params = await searchParams
  const q = typeof params.q === "string" ? params.q : ""
  const filter: UserFilter = USER_FILTERS.includes(params.filter as UserFilter) ? (params.filter as UserFilter) : "all"
  const page = Math.max(1, Number(params.page) || 1)
  const [{ rows, total }, timezone] = await Promise.all([listUsersForAdmin({ q, filter, page }), getAppTimezone()])

  return (
    <>
      {rows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No players found</EmptyTitle>
            <EmptyDescription>Try a different search or filter.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Player</TableHead>
                <TableHead className="hidden md:table-cell">Rating</TableHead>
                <TableHead className="hidden sm:table-cell">Profile</TableHead>
                <TableHead className="hidden lg:table-cell">Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className="relative">
                  <TableCell>
                    <Link
                      href={`/admin/users/${row.id}`}
                      className="flex items-center gap-3 after:absolute after:inset-0"
                    >
                      <PlayerAvatar name={row.name} photoUrl={row.photoUrl} className="size-9" />
                      <span className="grid min-w-0 leading-tight">
                        <span className="flex items-center gap-1.5 truncate font-medium">
                          {row.name}
                          {roleBadge(row.role) ? <Badge variant="secondary">{roleBadge(row.role)}</Badge> : null}
                          {row.banned ? <Badge variant="destructive">Banned</Badge> : null}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {row.handle ? `@${row.handle} · ` : ""}
                          {row.email}
                        </span>
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{row.rank ?? "-"}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {row.completed && row.approved ? (
                      <Badge variant="outline">Approved</Badge>
                    ) : row.completed ? (
                      <Badge>Waiting for approval</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-foreground/70">
                        Incomplete
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">
                    {formatDate(row.createdAt, timezone)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <ListPagination
        page={page}
        pageSize={USERS_PAGE_SIZE}
        total={total}
        basePath="/admin/users"
        params={{ q, filter: filter === "all" ? undefined : filter }}
      />
    </>
  )
}
