import type { Metadata } from "next"
import Link from "next/link"
import { Suspense } from "react"

import { ListPagination } from "@/components/list-pagination"
import { ListToolbar } from "@/components/list-toolbar"
import { PageHeader } from "@/components/page-header"
import { TableSkeleton } from "@/components/skeletons"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { manageTournamentPath } from "@/lib/hosts/paths"
import { formatDateTime, formatMoney } from "@/lib/format"
import { PaymentTasks } from "@/components/admin/payments/payment-tasks"
import { Skeleton } from "@/components/ui/skeleton"
import { METHOD_LABEL } from "@/lib/payments/manual"
import {
  listPaymentsForAdmin,
  PAYMENT_FILTERS,
  PAYMENTS_PAGE_SIZE,
  type AdminPaymentRow,
  type PaymentFilter,
} from "@/server/queries/admin-registrations"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Payments" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  succeeded: { label: "Paid", variant: "outline" },
  partially_refunded: { label: "Partly refunded", variant: "secondary" },
  refunded: { label: "Refunded", variant: "secondary" },
  pending: { label: "Pending", variant: "secondary" },
  expired: { label: "Expired", variant: "secondary" },
  failed: { label: "Failed", variant: "secondary" },
  waived: { label: "Fee waived", variant: "outline" },
}

/** How it was paid: Zelle, Venmo, Cash App, PayPal or cash (by hand), or by card (Stripe, or the test checkout). */
function methodBadge(p: AdminPaymentRow) {
  if (p.provider === "stripe") return <Badge variant="outline">Card</Badge>
  if (p.provider === "mock") return <Badge variant="outline">Test card</Badge>
  if (p.method) return <Badge variant="outline">{METHOD_LABEL[p.method]}</Badge>
  if (p.provider === "offline") return <Badge variant="outline">Comp</Badge>
  return null
}

export default function AdminPaymentsPage({ searchParams }: PageProps<"/admin/payments">) {
  return (
    <>
      <PageHeader
        title="Payments"
        description="Entry fees sent by Zelle, Venmo, Cash App or PayPal, paid by card or recorded in person, with refunds."
      />
      <Suspense fallback={<Skeleton className="mb-6 h-32 w-full rounded-xl" />}>
        <div className="mb-6 empty:hidden">
          <PaymentTasks />
        </div>
      </Suspense>
      <Suspense>
        <ListToolbar
          placeholder="Search player or tournament"
          defaultFilter="all"
          filters={[
            { value: "all", label: "All" },
            { value: "succeeded", label: "Paid" },
            { value: "refunds", label: "Refunds" },
            { value: "pending", label: "Pending" },
            { value: "failed", label: "Failed" },
          ]}
        />
      </Suspense>
      <Suspense fallback={<TableSkeleton rows={8} />}>
        <PaymentsTable searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function PaymentsTable({ searchParams }: { searchParams: PageProps<"/admin/payments">["searchParams"] }) {
  const params = await searchParams
  const q = typeof params.q === "string" ? params.q : ""
  const filter: PaymentFilter = PAYMENT_FILTERS.includes(params.filter as PaymentFilter)
    ? (params.filter as PaymentFilter)
    : "all"
  const page = Math.max(1, Number(params.page) || 1)
  const [{ rows, total }, timezone] = await Promise.all([listPaymentsForAdmin({ q, filter, page }), getAppTimezone()])

  if (rows.length === 0) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No payments</EmptyTitle>
          <EmptyDescription>
            {q || filter !== "all" ? "Try a different search or filter." : "Payments appear here as players register."}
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
              <TableHead>Player</TableHead>
              <TableHead className="hidden md:table-cell">Tournament</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="hidden lg:table-cell">Date</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  {/* Long emails would push the status off a phone screen. */}
                  <span className="grid max-w-44 leading-tight sm:max-w-none">
                    <span className="truncate font-medium">{p.payerName}</span>
                    <span className="truncate text-xs text-muted-foreground">{p.payerEmail}</span>
                  </span>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <Link
                    href={manageTournamentPath(p.hostHandle, p.tournamentId, "registrations")}
                    className="hover:underline"
                  >
                    {p.tournamentName}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(p.amountCents)}
                  {p.seats > 1 ? <span className="block text-xs text-muted-foreground">{p.seats} spots</span> : null}
                  {p.refundedCents ? (
                    <span className="block text-xs text-muted-foreground">−{formatMoney(p.refundedCents)}</span>
                  ) : null}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDateTime(p.createdAt, timezone)}
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={STATUS[p.status]?.variant ?? "secondary"}>
                      {p.provider === "manual" && p.status === "failed"
                        ? "Not received"
                        : (STATUS[p.status]?.label ?? p.status)}
                    </Badge>
                    {/* No money moved for a payment that wasn't found or a fee that was waived. */}
                    {(p.status === "failed" && p.provider === "manual") || p.status === "waived"
                      ? null
                      : methodBadge(p)}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ListPagination
        page={page}
        pageSize={PAYMENTS_PAGE_SIZE}
        total={total}
        basePath="/admin/payments"
        params={{ q, filter: filter === "all" ? undefined : filter }}
      />
    </>
  )
}
