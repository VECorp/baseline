import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Suspense } from "react"

import { PageHeader } from "@/components/page-header"
import { CardEditor } from "@/components/me/card-editor"
import { PlayerCardSkeleton } from "@/components/skeletons"
import { Skeleton } from "@/components/ui/skeleton"
import { getPlayerCardExtras } from "@/server/queries/player-stats"
import { buildCardData } from "@/server/queries/cards"
import { getMyProfile } from "@/server/queries/profile"
import { requireUser } from "@/server/session"

export const metadata: Metadata = { title: "My player card" }

export default function MyCardPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 md:py-10">
      <PageHeader
        title="My player card"
        description="Your stats, badges and debut fill in automatically as you play."
        back={{ href: "/me", label: "Dashboard" }}
      />
      <Suspense
        fallback={
          <div className="grid items-start gap-8 md:grid-cols-[minmax(0,22rem)_1fr]">
            <PlayerCardSkeleton className="mx-auto max-w-[20rem]" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
        }
      >
        <CardEditorLoader />
      </Suspense>
    </div>
  )
}

async function CardEditorLoader() {
  const user = await requireUser("/me/card")
  const [profile, extras] = await Promise.all([getMyProfile(user.id), getPlayerCardExtras(user.id)])
  if (!profile?.completedAt) redirect("/onboarding")
  return <CardEditor card={buildCardData(profile, new Date(), extras)} />
}
