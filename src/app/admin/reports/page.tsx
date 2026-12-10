import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuFlag } from "react-icons/lu"

import { ResolveReportButtons } from "@/components/admin/reports/resolve-report-buttons"
import { ListPagination } from "@/components/list-pagination"
import { ListToolbar } from "@/components/list-toolbar"
import { PageHeader } from "@/components/page-header"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { CardGridSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { formatDate, pluralize } from "@/lib/format"
import { REPORT_REASON_LABEL, REPORT_STATUS_LABEL } from "@/lib/hosts/reports"
import {
  listReportsForAdmin,
  REPORT_FILTERS,
  REPORTS_PAGE_SIZE,
  type AdminReport,
  type ReportFilter,
} from "@/server/queries/reports"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Reports" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <>
      <PageHeader
        title="Reports"
        description="What players reported about tournaments they played in. Upholding one gives the host a strike, and 2 in 12 months pause it."
      />
      <Suspense>
        <ListToolbar
          defaultFilter="open"
          filters={[
            { value: "open", label: "Open" },
            { value: "resolved", label: "Resolved" },
            { value: "all", label: "All" },
          ]}
        />
      </Suspense>
      <Suspense fallback={<CardGridSkeleton count={3} className="md:grid-cols-1" itemClassName="h-40" />}>
        <ReportList searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function ReportList({ searchParams }: { searchParams: PageProps<"/admin/reports">["searchParams"] }) {
  const params = await searchParams
  const filter: ReportFilter = REPORT_FILTERS.includes(params.filter as ReportFilter)
    ? (params.filter as ReportFilter)
    : "open"
  const page = Math.max(1, Number(params.page) || 1)
  const [{ rows, total }, timezone] = await Promise.all([listReportsForAdmin({ filter, page }), getAppTimezone()])

  if (!rows.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuFlag aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{filter === "open" ? "No reports waiting" : "No reports yet"}</EmptyTitle>
          <EmptyDescription>
            Players who played in a tournament can report it from its start until 14 days after.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <>
      <ul className="flex flex-col gap-3" aria-label="Reports">
        {rows.map((report) => (
          <ReportCard key={report.id} report={report} timezone={timezone} />
        ))}
      </ul>
      <ListPagination
        page={page}
        pageSize={REPORTS_PAGE_SIZE}
        total={total}
        basePath="/admin/reports"
        params={{ filter: filter === "open" ? undefined : filter }}
      />
    </>
  )
}

function ReportCard({ report, timezone }: { report: AdminReport; timezone: string }) {
  return (
    <li className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {REPORT_REASON_LABEL[report.reason]}
            {report.status === "open" ? null : (
              <Badge variant={report.status === "upheld" ? "default" : "secondary"}>
                {REPORT_STATUS_LABEL[report.status]}
              </Badge>
            )}
          </p>
          <p className="text-sm text-muted-foreground">
            <Link href={`/tournaments/${report.tournament.slug}`} className="underline-offset-4 hover:underline">
              {report.tournament.name}
            </Link>{" "}
            ({formatDate(report.tournament.startsAt, timezone)}) by{" "}
            <Link href={`/admin/hosts/${report.host.handle}`} className="underline-offset-4 hover:underline">
              {report.host.name}
            </Link>
          </p>
        </div>
        <span className="text-sm text-muted-foreground">Reported {formatDate(report.createdAt, timezone)}</span>
      </div>

      <div className="flex gap-3">
        <PlayerAvatar name={report.reporter.name} photoUrl={report.reporter.photoUrl} className="size-8" />
        <div className="min-w-0 flex-1 text-sm">
          <Link href={`/admin/users/${report.reporter.id}`} className="font-medium underline-offset-4 hover:underline">
            {report.reporter.name}
          </Link>
          {report.details ? (
            <p className="mt-1 text-pretty whitespace-pre-line">{report.details}</p>
          ) : (
            <p className="mt-1 text-muted-foreground">No details given.</p>
          )}
        </div>
      </div>

      {report.status === "open" ? (
        <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{reportHints(report) || "Waiting for an answer."}</p>
          <ResolveReportButtons
            reportId={report.id}
            tournamentName={report.tournament.name}
            host={{ name: report.host.name, official: report.host.official }}
            struck={report.struck}
          />
        </div>
      ) : (
        <p className="border-t pt-3 text-sm text-muted-foreground">
          {REPORT_STATUS_LABEL[report.status]}
          {report.resolvedBy ? ` by ${report.resolvedBy}` : ""}
          {report.resolvedAt ? ` on ${formatDate(report.resolvedAt, timezone)}` : ""}
          {report.resolutionNote ? `: ${report.resolutionNote}` : "."}
        </p>
      )}
    </li>
  )
}

/** What to keep in mind before answering an open report. */
function reportHints(report: AdminReport) {
  return [
    report.host.official ? "Baseline runs this one, so upholding gives no strike." : null,
    !report.host.official && report.struck
      ? `${report.host.name} already has a strike for it from another report.`
      : null,
    report.othersOpen ? `${pluralize(report.othersOpen, "other report")} about it still open.` : null,
  ]
    .filter(Boolean)
    .join(" ")
}
