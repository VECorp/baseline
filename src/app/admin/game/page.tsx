import type { Metadata } from "next"
import { Suspense } from "react"

import { GameForm } from "@/components/admin/game/game-form"
import { PageHeader } from "@/components/page-header"
import { FormSkeleton } from "@/components/skeletons"
import { getGameFormValues } from "@/server/queries/game"

export const metadata: Metadata = { title: "Game" }
// The admin check in admin/layout.tsx shows everyone else a 404 instead, which dev-only instant validation reports as an error.
export const instant = false

export default function AdminGamePage() {
  return (
    <>
      <PageHeader
        title="Tennis"
        description="Formats, court surfaces, NTRP ratings and playing hands, and how brackets are built. Changes apply to new tournaments; running ones keep the settings they started with."
      />
      <Suspense fallback={<FormSkeleton sections={5} />}>
        <GameSettings />
      </Suspense>
    </>
  )
}

async function GameSettings() {
  const { id, ...values } = await getGameFormValues()
  // Remount after a save that changed anything, so new formats, surfaces and ratings pick up their saved ids.
  return <GameForm key={`${id}:${JSON.stringify(values)}`} defaultValues={values} />
}
