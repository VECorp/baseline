import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { z } from "zod"

import { ScoringPad } from "@/components/live/scoring-pad"
import { Skeleton } from "@/components/ui/skeleton"
import { getLiveMatch } from "@/server/queries/live-scores"
import { scorerRole } from "@/server/services/live-scores"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "Scoring" }

/** The umpire's phone screen: full screen, no site header, so the buttons get the room. */
export default function ScoreMatchPage({ params }: PageProps<"/score/[matchId]">) {
  return (
    <main className="mx-auto min-h-svh max-w-md bg-background">
      <Suspense fallback={<PadSkeleton />}>
        <Pad params={params} />
      </Suspense>
    </main>
  )
}

function PadSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" className="flex min-h-svh flex-col gap-4 p-4">
      <Skeleton className="h-11" />
      <Skeleton className="h-28" />
      <Skeleton className="flex-1 rounded-xl" />
      <Skeleton className="flex-1 rounded-xl" />
    </div>
  )
}

async function Pad({ params }: { params: PageProps<"/score/[matchId]">["params"] }) {
  const { matchId } = await params
  const user = await requireUser(`/score/${matchId}`)
  if (!z.uuid().safeParse(matchId).success) notFound()
  const [match, role] = await Promise.all([getLiveMatch(matchId), scorerRole(user, matchId)])
  if (!match || !role) notFound()
  return <ScoringPad initial={match} role={role} />
}
