import type { Metadata, Route } from "next"
import Link from "next/link"
import { Suspense } from "react"
import { LuChevronRight, LuClipboardPen } from "react-icons/lu"

import { LiveTag } from "@/components/live/live-scoreboard"
import { PageHeader } from "@/components/page-header"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime } from "@/lib/format"
import { getMyScoringMatches } from "@/server/queries/live-scores"
import { getAppTimezone } from "@/server/queries/settings"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Keep score" }

export default function KeepScorePage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 md:py-10">
      <Suspense fallback={<ScoreListSkeleton />}>
        <ScoreList />
      </Suspense>
    </div>
  )
}

function ScoreListSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-20 rounded-lg" />
      <Skeleton className="h-20 rounded-lg" />
    </div>
  )
}

async function ScoreList() {
  const user = await requireUser("/score")
  const [matches, timezone] = await Promise.all([getMyScoringMatches(user.id), getAppTimezone()])
  return (
    <>
      <PageHeader
        title="Keep score"
        description="Matches you umpire, and your own matches that don't have an umpire. Tap one to score it point by point; everyone following the tournament sees it live."
      />
      {matches.length ? (
        <ul className="flex flex-col gap-3">
          {matches.map((m) => (
            <li key={m.id}>
              <Link
                href={`/score/${m.id}` as Route}
                className="flex min-h-16 items-center gap-3 rounded-lg border bg-card px-4 py-3 shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium">
                    {m.sides[0]?.name ?? "TBD"} vs {m.sides[1]?.name ?? "TBD"}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {[
                      m.tournament.name,
                      m.label,
                      m.court,
                      m.scheduledAt ? formatDateTime(new Date(m.scheduledAt), timezone) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                {m.started ? <LiveTag /> : null}
                <span className="text-xs text-muted-foreground">
                  {m.umpireId === user.id ? "Umpire" : "Your match"}
                </span>
                <LuChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LuClipboardPen aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No matches to score right now</EmptyTitle>
            <EmptyDescription>
              A match shows up here once both players are known, if the organizers made you its umpire or if it&apos;s
              your match and nobody is umpiring it.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </>
  )
}
