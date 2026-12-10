import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import { LuLock } from "react-icons/lu"

import { AdminTournamentCard } from "@/components/manage/tournaments/admin-tournament-card"
import { CancelTournamentCard } from "@/components/manage/tournaments/cancel-tournament-card"
import { CoverImageCard } from "@/components/manage/tournaments/cover-image-card"
import { TournamentForm, type FeesMode } from "@/components/manage/tournaments/tournament-form"
import { FormSkeleton } from "@/components/skeletons"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { requireHostTournament } from "@/server/authz"
import { takesEntryFees } from "@/server/payments/options"
import { getAppTimezone, getPaymentOptions } from "@/server/queries/settings"
import { getGameOptions, getManagedTournament, getTournamentFormValues } from "@/server/queries/tournaments"

export const metadata: Metadata = { title: "Tournament settings" }
// Everyone but the host's team (and admins) gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function TournamentSettingsPage({ params }: PageProps<"/manage/[host]/tournaments/[id]/settings">) {
  return (
    <Suspense fallback={<FormSkeleton sections={5} />}>
      <TournamentSettings params={params} />
    </Suspense>
  )
}

async function TournamentSettings({
  params,
}: {
  params: PageProps<"/manage/[host]/tournaments/[id]/settings">["params"]
}) {
  const { host, id } = await params
  const managed = await requireHostTournament(host, id, "run", "settings")
  const [timezone, payments, summary, game] = await Promise.all([
    getAppTimezone(),
    getPaymentOptions(),
    getManagedTournament(managed),
    getGameOptions(),
  ])
  const data = await getTournamentFormValues(managed, timezone)
  if (!data || !summary) notFound()
  // Players pay Baseline; hosts keep half of what the fees leave after prizes.
  const fees: FeesMode = takesEntryFees(payments) ? "on" : "off"

  if (data.status === "completed" || data.status === "canceled") {
    return (
      <div className="flex flex-col gap-5">
        <Alert>
          <LuLock aria-hidden />
          <AlertDescription>This tournament is {data.status}, so its settings can no longer change.</AlertDescription>
        </Alert>
        <CoverImageCard tournamentId={data.id} coverUrl={data.cover} />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-5">
      {data.status === "in_progress" ? (
        <Alert>
          <LuLock aria-hidden />
          <AlertDescription>
            Brackets are live. Only the description, court details and prizes can change now.
          </AlertDescription>
        </Alert>
      ) : null}
      <CoverImageCard tournamentId={data.id} coverUrl={data.cover} />
      <TournamentForm
        target={{ tournamentId: data.id }}
        defaultValues={data.values}
        game={game}
        locked={data.hasRegistrations}
        fees={fees}
        admin={managed.access === "admin"}
        hostShare={!summary.host.official}
      />
      {managed.access === "admin" ? (
        <AdminTournamentCard
          tournament={{
            id: data.id,
            name: data.values.name,
            status: data.status,
            featured: summary.featured,
            entryFeeCents: summary.entryFeeCents,
          }}
          host={summary.host}
        />
      ) : null}
      <CancelTournamentCard tournamentId={data.id} name={data.values.name} paid={summary.entryFeeCents > 0} />
    </div>
  )
}
