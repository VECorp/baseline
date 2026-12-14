import { TZDate } from "@date-fns/tz"
import { addDays, nextSaturday, set } from "date-fns"
import type { Metadata } from "next"
import { Suspense } from "react"

import { TournamentForm, type FeesMode } from "@/components/manage/tournaments/tournament-form"
import { PageHeader } from "@/components/page-header"
import { FormSkeleton } from "@/components/skeletons"
import { manageHostPath } from "@/lib/hosts/paths"
import { defaultModeId } from "@/lib/game/modes"
import { utcToLocalInput } from "@/lib/time"
import { requireManagedHost } from "@/server/authz"
import { takesEntryFees } from "@/server/payments/options"
import { getAppTimezone, getPaymentOptions } from "@/server/queries/settings"
import { getGameOptions } from "@/server/queries/tournaments"
import { DEFAULT_SCORING } from "@/engine/tennis-score"

export const metadata: Metadata = { title: "New tournament" }
// Everyone who can't create tournaments for this host gets a 404 here, which dev-only instant validation reports as an error.
export const instant = false

export default function NewTournamentPage({ params }: PageProps<"/manage/[host]/tournaments/new">) {
  return (
    <Suspense fallback={<FormSkeleton sections={5} />}>
      <NewTournament params={params} />
    </Suspense>
  )
}

async function NewTournament({ params }: { params: PageProps<"/manage/[host]/tournaments/new">["params"] }) {
  const { host: handle } = await params
  const host = await requireManagedHost(handle, "list")
  const [game, timezone, payments] = await Promise.all([getGameOptions(), getAppTimezone(), getPaymentOptions()])
  // Default: the first Saturday at least two days out, 10:00 in the community's time zone, with
  // registration closing the evening before (so it's never already closed, even on a Friday night).
  const saturday = set(nextSaturday(addDays(new TZDate(new Date(), timezone), 1)), {
    hours: 10,
    minutes: 0,
    seconds: 0,
    milliseconds: 0,
  })
  const deadline = set(addDays(saturday, -1), { hours: 20, minutes: 0 })
  const formatId = game.formats.find((f) => f.active)?.id ?? ""
  // Players pay Baseline (hosts keep half of what the fees leave after prizes). Without a way
  // to pay (Zelle and PayPal off) every tournament is free, with prizes the host provides.
  const fees: FeesMode = takesEntryFees(payments) ? "on" : "off"
  const paid = fees === "on"
  return (
    <>
      <PageHeader
        title="New tournament"
        description="It's saved as a draft. Publish it when you're ready to open registration."
        back={{ href: manageHostPath(host.handle, "tournaments"), label: "Tournaments" }}
      />
      <TournamentForm
        target={{ hostId: host.id, hostHandle: host.handle }}
        game={game}
        fees={fees}
        admin={host.access === "admin"}
        hostShare={!host.official}
        defaultValues={{
          name: "",
          formatId,
          modeId: defaultModeId(game.modes, formatId),
          description: "",
          startsAt: utcToLocalInput(saturday, timezone),
          registrationDeadline: utcToLocalInput(deadline, timezone),
          venueDetails: "",
          streamUrl: "",
          maxEntries: 16,
          entryFee: paid ? 10 : 0,
          // Baseline's rule: the winner takes 75% of entry fees, up to 50x the entry fee per player.
          payoutKind: paid ? "percent" : "fixed",
          payoutPlaces: paid ? [{ value: 75 }] : [],
          prizeCapMultiple: paid ? 50 : "",
          prizeNote: "",
          thirdPlaceMatch: true,
          drawMode: "tiered",
          tier: "open",
          scoring: DEFAULT_SCORING,
        }}
      />
    </>
  )
}
