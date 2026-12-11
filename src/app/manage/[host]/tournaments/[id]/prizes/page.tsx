import type { Metadata } from "next"
import { Suspense } from "react"
import { LuHandCoins, LuTriangleAlert } from "react-icons/lu"

import { MarkPaidButton, SettleButton, UndoPaidButton } from "@/components/manage/prizes/payout-actions"
import { PlayerAvatar } from "@/components/player/player-avatar"
import { TableSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { formatDate, formatMoney, formatPlacement, pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"
import { requireHostTournament } from "@/server/authz"
import { getTournamentMoney } from "@/server/queries/payments"
import { getTournamentPayouts, type AdminPayoutDivision, type AdminPayoutRow } from "@/server/queries/payouts"
import { getAppTimezone } from "@/server/queries/settings"

export const metadata: Metadata = { title: "Prizes" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function PrizesPage({ params }: PageProps<"/manage/[host]/tournaments/[id]/prizes">) {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Payouts params={params} />
    </Suspense>
  )
}

const sum = (rows: AdminPayoutRow[]) => rows.reduce((total, r) => total + r.amountCents, 0)

async function Payouts({ params }: { params: PageProps<"/manage/[host]/tournaments/[id]/prizes">["params"] }) {
  const { host, id } = await params
  const managed = await requireHostTournament(host, id, "run", "prizes")
  const [divisions, money, timezone] = await Promise.all([
    getTournamentPayouts(managed),
    getTournamentMoney(managed),
    getAppTimezone(),
  ])
  // Free tournaments' prizes come from the host, so there are no entry fees to weigh them against.
  const fees = money.collectedCents > 0

  if (!divisions.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LuHandCoins aria-hidden />
          </EmptyMedia>
          <EmptyTitle>No prizes to hand out yet</EmptyTitle>
          <EmptyDescription>
            Winners and what they&apos;re owed show up here as soon as a published bracket finishes.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const rows = divisions.flatMap((d) => d.rows)
  const owed = rows.filter((r) => r.status === "owed")
  const paid = rows.filter((r) => r.status === "paid")
  const review = rows.filter((r) => r.status === "needs_review")
  // What the standings say is owed in total: rows under review count at their corrected amounts.
  const prizes = rows.reduce(
    (total, r) => total + (r.status === "needs_review" ? (r.current?.cents ?? 0) : r.amountCents),
    0
  )
  const unclaimed = divisions.reduce((total, d) => total + d.unclaimedCents, 0)
  const finished = divisions.filter((d) => d.status === "completed").length

  return (
    <div className="flex flex-col gap-6">
      <div className={cn("grid gap-4", fees ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        <Card className="[--card-spacing:--spacing(5)]">
          <CardHeader>
            <CardDescription>To pay</CardDescription>
            <CardTitle className="font-sans text-4xl font-semibold tabular-nums">{formatMoney(sum(owed))}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {owed.length ? pluralize(owed.length, "payout") : review.length ? "Nothing new to pay" : "All settled"}
            {review.length ? ` · ${review.length} to review` : ""}
          </CardContent>
        </Card>
        <Card className="[--card-spacing:--spacing(5)]">
          <CardHeader>
            <CardDescription>Paid</CardDescription>
            {/* Payouts under review were paid too; the money already went out. */}
            <CardTitle className="font-sans text-4xl font-semibold tabular-nums">
              {formatMoney(sum(paid) + sum(review))}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {finished}/{divisions.length} {divisions.length === 1 ? "bracket" : "brackets"} finished
          </CardContent>
        </Card>
        {fees ? (
          <Card className="[--card-spacing:--spacing(5)]">
            <CardHeader>
              <CardDescription>Entry fees</CardDescription>
              <CardTitle className="font-sans text-4xl font-semibold tabular-nums">
                {formatMoney(money.netCents)}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {formatMoney(prizes)} in prizes
              {money.netCents >= prizes ? ` · ${formatMoney(money.netCents - prizes)} kept` : ""}
              {unclaimed ? ` (${formatMoney(unclaimed)} unclaimed)` : ""}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {review.length ? (
        <Alert className="border-amber-500/40 bg-amber-500/5">
          <LuTriangleAlert className="text-amber-600 dark:text-amber-500" aria-hidden />
          <AlertTitle>{pluralize(review.length, "payout")} to review</AlertTitle>
          <AlertDescription>
            {review.length === 1
              ? "A result changed after this was paid. Settle it once the difference is sorted out with the player."
              : "A result changed after these were paid. Settle each one once the difference is sorted out with the player."}
          </AlertDescription>
        </Alert>
      ) : null}

      {divisions.map((division) => (
        <DivisionPayouts key={division.id} division={division} showName={divisions.length > 1} timezone={timezone} />
      ))}
    </div>
  )
}

/** The line under a winner's name: how it was paid, what changed, or who's on the team. */
function detail(row: AdminPayoutRow, timezone: string) {
  if (row.status === "paid" && row.paidAt) {
    return [`Paid ${formatDate(row.paidAt, timezone)}`, row.paidByName ? `by ${row.paidByName}` : null, row.note]
      .filter(Boolean)
      .join(" · ")
  }
  if (row.status === "needs_review") {
    return row.current
      ? `Now ${formatPlacement(row.current.placeFrom, row.current.placeTo)} · ${formatMoney(row.current.cents)}`
      : "No longer in the money"
  }
  return row.members.length > 1 ? row.members.map((m) => m.fullName).join(", ") : null
}

const STATUS = {
  owed: { label: "To pay", variant: "outline" },
  paid: { label: "Paid", variant: "secondary" },
  needs_review: { label: "Review", variant: "destructive" },
} as const

function DivisionPayouts({
  division,
  showName,
  timezone,
}: {
  division: AdminPayoutDivision
  showName: boolean
  timezone: string
}) {
  const finished = division.status === "completed"
  return (
    <section aria-label={`${division.name} payouts`} className="flex flex-col gap-2">
      {showName ? <h2 className="text-sm font-medium">{division.name}</h2> : null}
      {!finished && !division.rows.length ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Payouts are worked out when this bracket finishes.
        </p>
      ) : !division.rows.length ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          Nobody finished in a paid place in this bracket.
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {division.rows.map((row) => (
            <li key={row.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="w-10 shrink-0 text-sm font-semibold tabular-nums">
                  {formatPlacement(row.placeFrom, row.placeTo)}
                </span>
                <span className="flex shrink-0 -space-x-2">
                  {row.members.slice(0, 3).map((m) => (
                    <PlayerAvatar
                      key={m.fullName}
                      name={m.fullName}
                      photoUrl={m.photoUrl}
                      className="size-7 ring-2 ring-card"
                    />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{row.entryName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{detail(row, timezone)}</span>
                </span>
              </div>
              {/* On phones this drops under the name, lined up with it. */}
              <div className="ml-13 flex items-center gap-3 sm:ml-0 sm:shrink-0">
                <span className="text-sm font-semibold tabular-nums">{formatMoney(row.amountCents)}</span>
                <Badge variant={STATUS[row.status].variant}>{STATUS[row.status].label}</Badge>
                <span className="ml-auto flex justify-end sm:w-28">
                  {row.status === "owed" ? (
                    <MarkPaidButton row={row} />
                  ) : row.status === "paid" ? (
                    <UndoPaidButton row={row} />
                  ) : (
                    <SettleButton row={row} />
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
